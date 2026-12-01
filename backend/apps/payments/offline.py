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
    purchase: Purchase
    tickets: list
    user: object
    user_created: bool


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


@transaction.atomic
def issue_offline_tickets(*, product, tier, quantity, buyer_name, buyer_email,
                          method, amount=None, note='', issued_by=None):
    """
    Create `quantity` tickets for `buyer_email`. Returns an OfflineIssueResult;
    raises OfflineIssueError (and creates nothing) if they can't be issued.
    """
    from apps.events.fast_models import FastEventTicket

    if product.product_type != Product.ProductType.EVENT:
        raise OfflineIssueError("Offline tickets can only be issued for events.")
    if not 1 <= quantity <= MAX_TICKETS_PER_ISSUE:
        raise OfflineIssueError(f"Quantity must be between 1 and {MAX_TICKETS_PER_ISSUE}.")
    if method not in Payment.OfflineMethod.values:
        raise OfflineIssueError("Choose how the ticket was paid for.")
    if method == Payment.OfflineMethod.COMPLIMENTARY and not note.strip():
        raise OfflineIssueError("Say why these tickets are free (e.g. \"Influencer guest\").")

    # Lock the tier so a concurrent online purchase can't take the same tickets.
    tier = TicketTier.objects.select_for_update().get(pk=tier.pk)
    if not product.ticket_tiers.filter(pk=tier.pk).exists():
        raise OfflineIssueError("That ticket type does not belong to this event.")
    if not tier.is_active:
        raise OfflineIssueError(f"The \"{tier.display_name}\" ticket type is switched off.")
    if tier.remaining_quantity < quantity:
        raise OfflineIssueError(
            f"Only {max(tier.remaining_quantity, 0)} \"{tier.display_name}\" ticket(s) left, "
            f"you asked for {quantity}."
        )

    if method == Payment.OfflineMethod.COMPLIMENTARY:
        total = Decimal('0.00')
    elif amount in (None, ''):
        total = _money(tier.price * quantity)
    else:
        total = _money(amount)
        if total < 0:
            raise OfflineIssueError("The amount paid cannot be negative.")

    buyer, created = _find_or_create_buyer(buyer_email, buyer_name)

    recent = Payment.objects.filter(
        payment_provider=Payment.PaymentProvider.OFFLINE, user=buyer,
        purchases__product=product, purchases__selected_ticket_tier=tier,
        purchases__quantity=quantity, created_at__gte=timezone.now() - DUPLICATE_WINDOW,
    ).first()
    if recent:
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
        issued_by=issued_by,
        gateway_response=f"Issued offline by {getattr(issued_by, 'email', 'unknown')}",
    )
    purchase = Purchase.objects.create(
        payment=payment, product=product, quantity=quantity,
        unit_price=_money(total / quantity), total_price=total,
        selected_ticket_tier=tier,
    )

    tickets = []
    for _ in range(quantity):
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

    TicketTier.objects.filter(pk=tier.pk).update(quantity_sold=F('quantity_sold') + quantity)
    logger.info("Offline tickets issued: %s x%s to %s by %s (%s)",
                product.title, quantity, buyer.email, getattr(issued_by, 'email', '?'), payment.reference)
    return OfflineIssueResult(payment=payment, purchase=purchase, tickets=tickets, user=buyer, user_created=created)


def email_offline_tickets(payment):
    """
    Email (or re-email) the QR tickets for an offline payment to the buyer.
    Returns True if the email went out, False if it failed — the tickets exist
    either way, so a failure is something to retry, not to redo.
    """
    from apps.events.fast_models import FastEventTicket
    from users.utils import send_event_ticket_email

    tickets = list(
        FastEventTicket.objects.filter(purchase__payment=payment).select_related('purchase', 'event').order_by('id')
    )
    if not tickets:
        return False
    from users.serializers import is_unclaimed_offline_account
    claim = is_unclaimed_offline_account(payment.user)
    return bool(send_event_ticket_email(payment.user, tickets[0].event, tickets, claim_account=claim))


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
