"""
Offline ticket issuing: staff hand out event tickets for money collected
outside Darra (cash, bank transfer, POS) or give them free.

An offline ticket is a normal ticket in every way that matters at the gate —
same Purchase, same library entry, same QR-coded PNG, same scanner — but it
never touches the money side: no seller commission and no seller earnings, so
it cannot add to anyone's withdrawable balance (the cash is already with the
organiser).

Everything happens in one transaction, with the ticket tier locked, so an
offline sale and an online sale of the last ticket can never both succeed.
"""
import logging
import uuid
from dataclasses import dataclass
from datetime import timedelta
from decimal import Decimal, ROUND_HALF_UP

from django.contrib.auth import get_user_model
from django.db import transaction
from django.db.models import F
from django.utils import timezone

from products.models import Product, TicketTier
from .models import Payment, Purchase, UserLibrary

logger = logging.getLogger(__name__)
User = get_user_model()

MAX_TICKETS_PER_ISSUE = 50
# A second identical issue this soon after the first is almost certainly a
# double-click on the submit button, not a second buyer.
DUPLICATE_WINDOW = timedelta(seconds=60)


class OfflineIssueError(Exception):
    """A reason, written for the admin who pressed the button, why nothing was issued."""


@dataclass
class OfflineIssueResult:
    payment: Payment
    purchases: list
    tickets: list
    user: object
    user_created: bool

    @property
    def purchase(self):
        """The first purchase (kept for callers that only care about one)."""
        return self.purchases[0]

    @property
    def product(self):
        return self.purchases[0].product

    @property
    def summary(self):
        """"1 × VIP, 2 × Regular"."""
        return ', '.join(f"{p.quantity} × {p.selected_ticket_tier.display_name}" for p in self.purchases)


def _money(value):
    return Decimal(value).quantize(Decimal('0.01'), rounding=ROUND_HALF_UP)


def _find_or_create_buyer(email, name):
    """
    The buyer's account. An existing account (matched ignoring case) is reused
    untouched. Otherwise a placeholder buyer is created with no usable password
    and unverified: the buyer claims it simply by signing up with the same email
    (see UserRegistrationSerializer), after which the tickets are in their library.
    """
    email = User.objects.normalize_email(email.strip()).lower()
    existing = User.objects.filter(email__iexact=email).first()
    if existing:
        return existing, False
    user = User.objects.create_user(
        email=email, password=None, full_name=name.strip(), user_type=User.UserType.BUYER,
    )
    return user, True


def _clean_copies(emails, buyer_email):
    """The extra addresses, lower-cased, without repeats and without the buyer's own."""
    seen, out = {buyer_email.strip().lower()}, []
    for e in emails or ():
        e = User.objects.normalize_email(str(e).strip()).lower()
        if e and e not in seen:
            seen.add(e)
            out.append(e)
    return out


def _split_total(total, list_amounts, quantities):
    """
    Share one amount paid across ticket types in proportion to their list price
    (or quantity, if they are all free), so each line's total adds up to exactly
    what was paid: the last line takes the rounding remainder.
    """
    weights = list_amounts if sum(list_amounts) > 0 else [Decimal(q) for q in quantities]
    weight_sum = sum(weights)
    shares, running = [], Decimal('0.00')
    for i, w in enumerate(weights):
        share = total - running if i == len(weights) - 1 else _money(total * w / weight_sum)
        shares.append(share)
        running += share
    return shares


@transaction.atomic
def issue_offline_tickets(*, product, lines, buyer_name, buyer_email, method,
                          amount=None, note='', issued_by=None, copy_emails=()):
    """
    Create tickets for `buyer_email`: `lines` is a list of (TicketTier, quantity),
    e.g. one VIP and two Regular, all issued as ONE payment so they go out in ONE
    email. Returns an OfflineIssueResult; raises OfflineIssueError (and creates
    nothing at all, not even for the lines that were fine) if they can't be issued.
    """
    from apps.events.fast_models import FastEventTicket

    # Merge repeated tiers and drop empty lines.
    wanted = {}
    for tier, qty in lines:
        if qty:
            wanted[tier.pk] = wanted.get(tier.pk, 0) + int(qty)
    if not wanted:
        raise OfflineIssueError("Enter how many tickets to issue for at least one ticket type.")
    if any(q < 0 for q in wanted.values()):
        raise OfflineIssueError("Ticket quantities cannot be negative.")
    total_qty = sum(wanted.values())
    if total_qty > MAX_TICKETS_PER_ISSUE:
        raise OfflineIssueError(f"You can issue at most {MAX_TICKETS_PER_ISSUE} tickets at a time.")
    if product.product_type != Product.ProductType.EVENT:
        raise OfflineIssueError("Offline tickets can only be issued for events.")
    if method not in Payment.OfflineMethod.values:
        raise OfflineIssueError("Choose how the ticket was paid for.")
    if method == Payment.OfflineMethod.COMPLIMENTARY and not note.strip():
        raise OfflineIssueError("Say why these tickets are free (e.g. \"Influencer guest\").")

    # Lock every tier involved (always in the same order) so a concurrent online
    # purchase can't take the same tickets, and two issues can't deadlock.
    tiers = {t.pk: t for t in TicketTier.objects.select_for_update().filter(pk__in=wanted).order_by('pk')}
    allowed = set(product.ticket_tiers.filter(pk__in=wanted).values_list('pk', flat=True))
    for tier_id, qty in sorted(wanted.items()):
        tier = tiers.get(tier_id)
        if tier is None or tier_id not in allowed:
            raise OfflineIssueError("One of those ticket types does not belong to this event.")
        if not tier.is_active:
            raise OfflineIssueError(f"The \"{tier.display_name}\" ticket type is switched off.")
        if tier.remaining_quantity < qty:
            raise OfflineIssueError(
                f"Only {max(tier.remaining_quantity, 0)} \"{tier.display_name}\" ticket(s) left, "
                f"you asked for {qty}."
            )
    ordered = sorted(wanted.items(), key=lambda kv: (tiers[kv[0]].price, kv[0]))   # cheapest first, stable
    list_amounts = [_money(tiers[tid].price * qty) for tid, qty in ordered]

    if method == Payment.OfflineMethod.COMPLIMENTARY:
        total = Decimal('0.00')
    elif amount in (None, ''):
        total = _money(sum(list_amounts))
    else:
        total = _money(amount)
        if total < 0:
            raise OfflineIssueError("The amount paid cannot be negative.")

    buyer, created = _find_or_create_buyer(buyer_email, buyer_name)

    # The same set of tickets for the same buyer a moment ago is a double-click.
    signature = sorted(wanted.items())
    window = timezone.now() - DUPLICATE_WINDOW
    for recent in Payment.objects.filter(payment_provider=Payment.PaymentProvider.OFFLINE, user=buyer,
                                         created_at__gte=window, purchases__product=product).distinct():
        recent_sig = sorted((p.selected_ticket_tier_id, p.quantity) for p in recent.purchases.all())
        if recent_sig == signature:
            raise OfflineIssueError(
                f"These tickets were just issued to {buyer.email} (reference {recent.reference}). "
                "If you really need a second set, wait a minute and try again."
            )

    payment = Payment.objects.create(
        user=buyer,
        reference=f"OFFLINE-{uuid.uuid4().hex[:10].upper()}",
        amount=total,
        currency='NGN',
        status=Payment.PaymentStatus.SUCCESS,
        payment_provider=Payment.PaymentProvider.OFFLINE,
        channel=method,
        offline_method=method,
        offline_note=note.strip()[:255],
        offline_copies=', '.join(_clean_copies(copy_emails, buyer.email)),
        issued_by=issued_by,
        gateway_response=f"Issued offline by {getattr(issued_by, 'email', 'unknown')}",
    )

    shares = _split_total(total, list_amounts, [q for _, q in ordered])
    purchases, tickets = [], []
    for (tier_id, qty), share in zip(ordered, shares):
        tier = tiers[tier_id]
        purchase = Purchase.objects.create(
            payment=payment, product=product, quantity=qty,
            unit_price=_money(share / qty), total_price=share, selected_ticket_tier=tier,
        )
        purchases.append(purchase)
        for _ in range(qty):
            # One library entry per ticket, exactly as an online purchase does.
            UserLibrary.objects.create(user=buyer, product=product, purchase=purchase, quantity=1)
            ticket = FastEventTicket.objects.create(purchase=purchase, buyer=buyer, event=product)
            if not ticket.ticket_png:
                # The PNG is generated on save but failures are swallowed there;
                # without it there is nothing to email, so fail and roll back.
                raise OfflineIssueError(
                    "The ticket image could not be created, so nothing was issued. Try again."
                )
            tickets.append(ticket)
        TicketTier.objects.filter(pk=tier.pk).update(quantity_sold=F('quantity_sold') + qty)

    logger.info("Offline tickets issued: %s [%s] to %s by %s (%s)", product.title,
                ', '.join(f"{q}x{tiers[t].display_name}" for t, q in ordered), buyer.email,
                getattr(issued_by, 'email', '?'), payment.reference)
    return OfflineIssueResult(payment=payment, purchases=purchases, tickets=tickets, user=buyer, user_created=created)


@dataclass
class EmailOutcome:
    """Who the tickets reached and who they did not. Truthy only if nobody failed."""
    sent: list
    failed: list

    def __bool__(self):
        return bool(self.sent) and not self.failed


def email_offline_tickets(payment):
    """
    Email (or re-email) the QR tickets for an offline payment: to the buyer, and
    to each address that was added as a copy. Each address gets its own message,
    so one bad address cannot stop the others and the failure names it. The
    tickets exist either way, so a failure is something to retry, not to redo.
    """
    from apps.events.fast_models import FastEventTicket
    from users.serializers import is_unclaimed_offline_account
    from users.utils import send_event_ticket_email

    tickets = list(
        FastEventTicket.objects.filter(purchase__payment=payment).select_related('purchase', 'event').order_by('id')
    )
    if not tickets:
        return EmailOutcome(sent=[], failed=[payment.user.email])
    event = tickets[0].event
    claim = is_unclaimed_offline_account(payment.user)

    outcome = EmailOutcome(sent=[], failed=[])
    buyer_ok = send_event_ticket_email(payment.user, event, tickets, claim_account=claim)
    (outcome.sent if buyer_ok else outcome.failed).append(payment.user.email)
    for address in [e.strip() for e in payment.offline_copies.split(',') if e.strip()]:
        ok = send_event_ticket_email(payment.user, event, tickets, to_email=address, is_copy=True)
        (outcome.sent if ok else outcome.failed).append(address)
    return outcome


@transaction.atomic
def void_offline_payment(payment):
    """
    Cancel an offline payment: its tickets stop working at the gate, they leave
    the buyer's library and the seats go back on sale. Returns the number of
    tickets voided; 0 if there was nothing to void.
    """
    payment = Payment.objects.select_for_update().get(pk=payment.pk)
    if not payment.is_offline or payment.status != Payment.PaymentStatus.SUCCESS:
        return 0
    voided = 0
    for purchase in payment.purchases.select_related('selected_ticket_tier'):
        if purchase.selected_ticket_tier_id:
            TicketTier.objects.filter(pk=purchase.selected_ticket_tier_id).update(
                quantity_sold=F('quantity_sold') - purchase.quantity
            )
        UserLibrary.objects.filter(purchase=purchase).delete()
        voided += purchase.quantity
    payment.status = Payment.PaymentStatus.CANCELLED
    payment.save(update_fields=['status', 'updated_at'])
    return voided
