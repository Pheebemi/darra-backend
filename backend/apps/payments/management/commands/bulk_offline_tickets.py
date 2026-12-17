"""
Issue offline tickets to many people at once from a CSV file, and email each
person their QR tickets. It does exactly what the "Issue offline tickets" form
in Django admin does, once per row.

The CSV needs a header row. Only `name` and `email` are required:

    name,email,tier,quantity,method,amount,note
    Amina Bello,amina@example.com,VIP,1,transfer,10000,GTB ref 4471
    John Musa,john@example.com,Regular,2,,,

Empty cells fall back to the command's options (--tier, --method, --note).
`amount` is what the person paid for all their tickets; leave it empty to use
the ticket prices. Complimentary tickets are free and need a note.

    python manage.py bulk_offline_tickets tickets.csv --event taraba-social-media-festival --tier Regular --method transfer
        Dry run: checks every row and lists what would be issued. Nothing is created or sent.

    ... the same command with --send
        Issues and emails, up to --limit people per run (default 40).

Running it again is safe: anyone who already has tickets for the event is
skipped, so a second run just carries on with the rest of the list.
"""

import csv
import re
import time
import unicodedata
from dataclasses import dataclass
from decimal import Decimal, InvalidOperation
from pathlib import Path

from django.contrib.auth import get_user_model
from django.core.exceptions import ValidationError
from django.core.management.base import BaseCommand, CommandError
from django.core.validators import validate_email
from django.utils import timezone

from apps.payments.models import Payment, Purchase
from apps.payments.offline import (
    MAX_TICKETS_PER_ISSUE,
    OfflineIssueError,
    email_offline_tickets,
    issue_offline_tickets,
)
from products.models import Product

User = get_user_model()

METHODS = {
    'cash': 'cash', 'transfer': 'transfer', 'bank transfer': 'transfer', 'bank': 'transfer',
    'pos': 'pos', 'complimentary': 'complimentary', 'free': 'complimentary', 'comp': 'complimentary',
}
# Stop if this many emails in a row fail: the email service is down or the daily
# quota is spent, and issuing more tickets nobody receives would not help.
MAX_EMAIL_FAILURES_IN_A_ROW = 3


@dataclass
class Row:
    line: int
    name: str
    email: str
    tier: object = None
    quantity: int = 1
    method: str = ''
    amount: object = None
    note: str = ''
    problem: str = ''   # can't be issued as written; left out
    skip: str = ''      # fine, but this person already has tickets

    @property
    def what(self):
        return f"{self.quantity} x {self.tier.display_name}" if self.tier else '?'


def find_event(value):
    qs = Product.objects.filter(product_type=Product.ProductType.EVENT)
    event = qs.filter(slug=value).first() or (qs.filter(pk=int(value)).first() if value.isdigit() else None)
    if event:
        return event
    listing = '\n'.join(f'  {e.slug or e.pk}   {e.title}' for e in qs.order_by('-created_at')[:20])
    raise CommandError(f'No event "{value}". Use one of these:\n{listing}')


def match_tier(tiers, text):
    """A ticket type by its name, or by one word of it when only one type has that word ("VIP")."""
    t = ' '.join(text.split()).lower()
    exact = [x for x in tiers if t in (x.name.lower(), x.display_name.lower())]
    if len(exact) == 1:
        return exact[0], ''
    word = re.compile(rf'\b{re.escape(t)}\b')
    by_word = [x for x in tiers if any(word.search(n.lower()) for n in {x.name, x.display_name})]
    if len(by_word) == 1:
        return by_word[0], ''
    names = ', '.join(x.display_name for x in tiers)
    if by_word:
        return None, f'"{text}" matches more than one ticket type ({", ".join(x.display_name for x in by_word)}); write it in full'
    return None, f'no ticket type called "{text}" (this event has: {names})'


def parse_amount(text):
    cleaned = re.sub(r'[\s,₦]|^N(?=\d)|^NGN', '', text.strip(), flags=re.I)
    try:
        value = Decimal(cleaned)
    except InvalidOperation:
        return None, f'amount "{text}" is not a number'
    if value < 0:
        return None, 'amount cannot be negative'
    return value, ''


def clean(text):
    """Trim, drop invisible characters that ride along when names are copied from
    WhatsApp (word joiners, zero-width spaces), and collapse runs of spaces."""
    visible = ''.join(ch for ch in (text or '') if unicodedata.category(ch) != 'Cf')
    return ' '.join(visible.split())


class Command(BaseCommand):
    help = 'Issue offline tickets to everyone in a CSV file and email them (dry run unless --send).'

    def add_arguments(self, parser):
        parser.add_argument('csv_file', help='CSV with a header row: name,email[,tier,quantity,method,amount,note]')
        parser.add_argument('--event', required=True, help='The event slug (or id), e.g. taraba-social-media-festival')
        parser.add_argument('--tier', default='', help='Ticket type for rows that leave "tier" empty, e.g. Regular')
        parser.add_argument('--method', default='', help='How they paid, for rows that leave it empty: cash, transfer, pos or complimentary')
        parser.add_argument('--note', default='', help='Note for rows that leave it empty (required for complimentary)')
        parser.add_argument('--by', default='', help='Your admin email, recorded as who issued the tickets')
        parser.add_argument('--send', action='store_true', help='Actually issue and email. Without it, nothing is created.')
        parser.add_argument('--limit', type=int, default=40,
                            help='Most people to issue to in one run (default 40, to stay within the daily email quota)')
        parser.add_argument('--no-email', action='store_true', help='Issue the tickets but do not email them')
        parser.add_argument('--allow-repeat', action='store_true',
                            help='Also issue to people who already have tickets for this event')
        parser.add_argument('--pause', type=float, default=0.6, help='Seconds between people (default 0.6)')

    # ── reading and checking ──────────────────────────────────────────────
    def handle(self, *args, **o):
        if o['limit'] < 1:
            raise CommandError('--limit must be at least 1.')
        path = Path(o['csv_file'])
        if not path.is_file():
            raise CommandError(f'File not found: {path}')
        event = find_event(o['event'])
        issued_by = None
        if o['by']:
            issued_by = User.objects.filter(email__iexact=o['by'].strip(), is_staff=True).first()
            if not issued_by:
                raise CommandError(f'No staff account with the email {o["by"]}.')

        tiers = list(event.ticket_tiers.order_by('price', 'pk'))
        default_tier, default_method = None, ''
        if o['tier']:
            default_tier, err = match_tier(tiers, o['tier'])
            if err:
                raise CommandError(f'--tier: {err}.')
        if o['method']:
            default_method = METHODS.get(o['method'].strip().lower(), '')
            if not default_method:
                raise CommandError('--method must be cash, transfer, pos or complimentary.')

        rows = self._read(path, tiers, default_tier, default_method, o['note'].strip())
        if not o['allow_repeat']:
            self._mark_existing(rows, event)

        ready = [r for r in rows if not r.problem and not r.skip]
        self.stdout.write(f'Event: {event.title}\n')
        for r in rows:
            status = f'PROBLEM: {r.problem}' if r.problem else f'skip: {r.skip}' if r.skip else 'ok'
            self.stdout.write(f'  row {r.line:<4} {r.email:<36} {r.what:<34} {status}')
        self._summary(rows, ready, tiers)

        if not o['send']:
            self.stdout.write(self.style.WARNING(
                '\nDry run: nothing was issued or sent. Add --send to issue and email the "ok" rows.'))
            return
        self._send(path, event, ready[:o['limit']], len(ready), issued_by, o)

    def _read(self, path, tiers, default_tier, default_method, default_note):
        with path.open(newline='', encoding='utf-8-sig') as fh:
            reader = csv.DictReader(fh)
            if not reader.fieldnames:
                raise CommandError('The file is empty.')
            headers = {h: (h or '').strip().lower() for h in reader.fieldnames}
            if not {'name', 'email'} <= set(headers.values()):
                raise CommandError('The first row must be headers, at least: name,email '
                                   '(optional: tier,quantity,method,amount,note).')
            rows, seen = [], {}
            for i, raw in enumerate(reader, start=2):
                cell = {headers[k]: clean(v) for k, v in raw.items() if k in headers}
                if not any(cell.values()):
                    continue  # blank line
                rows.append(self._row(i, cell, tiers, default_tier, default_method, default_note, seen))
        if not rows:
            raise CommandError('The file has no rows under the header.')
        return rows

    def _row(self, line, cell, tiers, default_tier, default_method, default_note, seen):
        r = Row(line=line, name=cell.get('name', ''), email=cell.get('email', '').lower())
        problems = []
        if not r.name:
            problems.append('name is empty')
        try:
            validate_email(r.email)
        except ValidationError:
            problems.append(f'"{r.email}" is not a valid email')
        else:
            if r.email in seen:
                problems.append(f'listed twice (also row {seen[r.email]}); use the quantity column for more tickets')
            else:
                seen[r.email] = line

        if cell.get('tier'):
            r.tier, err = match_tier(tiers, cell['tier'])
            if err:
                problems.append(err)
        else:
            r.tier = default_tier
            if not r.tier:
                problems.append('no ticket type (fill the tier column or use --tier)')

        qty = cell.get('quantity') or '1'
        if not qty.isdigit() or not 1 <= int(qty) <= MAX_TICKETS_PER_ISSUE:
            problems.append(f'quantity must be a whole number from 1 to {MAX_TICKETS_PER_ISSUE}')
        else:
            r.quantity = int(qty)

        if cell.get('method'):
            r.method = METHODS.get(cell['method'].lower(), '')
            if not r.method:
                problems.append(f'method "{cell["method"]}" must be cash, transfer, pos or complimentary')
        else:
            r.method = default_method
            if not r.method:
                problems.append('no payment method (fill the method column or use --method)')

        r.note = cell.get('note') or default_note
        if r.method == 'complimentary' and not r.note:
            problems.append('complimentary tickets need a note saying why (note column or --note)')
        if cell.get('amount') and r.method != 'complimentary':
            r.amount, err = parse_amount(cell['amount'])
            if err:
                problems.append(err)
        r.problem = '; '.join(problems)
        return r

    def _mark_existing(self, rows, event):
        # Anyone with a successful purchase for this event, online or offline (voided
        # offline tickets are cancelled, so they don't count). Compared ignoring case.
        have = {e.lower() for e in Purchase.objects
                .filter(product=event, payment__status=Payment.PaymentStatus.SUCCESS)
                .values_list('payment__user__email', flat=True)}
        for r in rows:
            if not r.problem and r.email in have:
                r.skip = 'already has tickets for this event'

    def _summary(self, rows, ready, tiers):
        need = {}
        for r in ready:
            need[r.tier] = need.get(r.tier, 0) + r.quantity
        n_problem = sum(1 for r in rows if r.problem)
        n_skip = sum(1 for r in rows if r.skip)
        tickets = sum(need.values())
        self.stdout.write(f'\n{len(ready)} to issue ({tickets} ticket(s)), {n_skip} skipped, {n_problem} with problems.')
        for tier, qty in need.items():
            left = tier.remaining_quantity
            warn = self.style.ERROR(f'  only {left} left, so some rows will fail') if qty > left else ''
            self.stdout.write(f'  {tier.display_name}: {qty} needed, {left} left{warn}')

    # ── issuing ───────────────────────────────────────────────────────────
    def _send(self, path, event, batch, total_ready, issued_by, o):
        results, issued, failed_rows, email_failures, in_a_row = [], 0, 0, 0, 0
        self.stdout.write('')
        for r in batch:
            try:
                result = issue_offline_tickets(
                    product=event, lines=[(r.tier, r.quantity)], buyer_name=r.name, buyer_email=r.email,
                    method=r.method, amount=r.amount, note=r.note, issued_by=issued_by,
                )
            except OfflineIssueError as exc:
                failed_rows += 1
                results.append((r, 'not issued', '', str(exc)))
                self.stderr.write(self.style.ERROR(f'  row {r.line} {r.email}: NOT issued: {exc}'))
                continue
            issued += 1
            ref = result.payment.reference
            if o['no_email']:
                results.append((r, 'issued, not emailed', ref, ''))
                self.stdout.write(f'  row {r.line} {r.email}: issued {r.what} ({ref})')
                continue
            outcome = email_offline_tickets(result.payment)
            if outcome:
                in_a_row = 0
                results.append((r, 'issued and emailed', ref, ''))
                self.stdout.write(f'  row {r.line} {r.email}: issued {r.what} and emailed ({ref})')
            else:
                in_a_row += 1
                email_failures += 1
                results.append((r, 'issued, EMAIL FAILED', ref, 'use "Resend ticket email" in admin'))
                self.stderr.write(self.style.ERROR(
                    f'  row {r.line} {r.email}: issued ({ref}) but the email FAILED'))
                if in_a_row >= MAX_EMAIL_FAILURES_IN_A_ROW:
                    self.stderr.write(self.style.ERROR(
                        f'Stopping: {MAX_EMAIL_FAILURES_IN_A_ROW} emails failed in a row (email service down or '
                        'daily limit reached). Run the same command again later to carry on.'))
                    break
            if o['pause']:
                time.sleep(o['pause'])

        report = path.with_name(f'{path.stem}-results-{timezone.now():%Y%m%d-%H%M%S}.csv')
        with report.open('w', newline='', encoding='utf-8') as fh:
            w = csv.writer(fh)
            w.writerow(['row', 'name', 'email', 'tickets', 'status', 'reference', 'detail'])
            for r, status, ref, detail in results:
                w.writerow([r.line, r.name, r.email, r.what, status, ref, detail])
        left = total_ready - issued
        self.stdout.write(self.style.SUCCESS(
            f'\nDone: {issued} issued, {failed_rows} not issued, {email_failures} email(s) failed. '
            f'{max(left, 0)} still without tickets: run the same command again to carry on '
            '(people who already got tickets are skipped).'))
        self.stdout.write(f'Results saved to {report}')
        if email_failures:
            self.stdout.write('For failed emails: Django admin → Events → Offline tickets, search the reference, '
                              'tick it, and run "Resend ticket email".')
