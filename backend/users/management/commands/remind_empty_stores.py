"""
One-off "add your first product" reminder for sellers whose store is empty.

    python manage.py remind_empty_stores --test-to you@example.com
        Send ONE preview of the email to that address. Nobody is marked as reminded.

    python manage.py remind_empty_stores
        Dry run: list the sellers who would get it. Nothing is sent.

    python manage.py remind_empty_stores --send --limit 30
        Send to the next 30 (newest sign-ups first), marking each as reminded.
        Run it again later to send the next batch; sellers already reminded are skipped.
"""

import time

from django.core.exceptions import ValidationError
from django.core.management.base import BaseCommand, CommandError
from django.core.validators import validate_email
from django.contrib.auth import get_user_model
from django.utils import timezone

from users.reminders import empty_store_sellers
from users.utils import send_create_product_reminder_email

User = get_user_model()

# Stop if this many sends in a row fail: the email service is down or the daily
# quota is spent, and carrying on would only hammer it.
MAX_CONSECUTIVE_FAILURES = 3


class Command(BaseCommand):
    help = 'Remind sellers with an empty store to add their first product (one-off, run by hand).'

    def add_arguments(self, parser):
        parser.add_argument('--test-to', metavar='EMAIL', help='Send one preview to this address and stop.')
        parser.add_argument('--send', action='store_true', help='Actually send. Without it, only lists who would get it.')
        parser.add_argument('--limit', type=int, default=30,
                            help='Most emails to send in one run (default 30, to stay within the daily email quota).')
        parser.add_argument('--min-age-days', type=int, default=2,
                            help='Skip sellers who joined more recently than this (default 2).')
        parser.add_argument('--pause', type=float, default=0.6,
                            help='Seconds between emails (default 0.6, under the email service rate limit).')

    def handle(self, *args, **opts):
        if opts['limit'] < 1:
            raise CommandError('--limit must be at least 1.')
        if opts['test_to']:
            if opts['send']:
                raise CommandError('Use --test-to on its own: it only sends a preview.')
            return self._preview(opts['test_to'])

        sellers = empty_store_sellers(opts['min_age_days'])
        total = sellers.count()
        batch = list(sellers[:opts['limit']])
        if not batch:
            self.stdout.write('No sellers need this reminder.')
            return

        verb = 'Sending to' if opts['send'] else 'Would send to'
        self.stdout.write(f'{total} seller(s) have an empty store. {verb} {len(batch)} now:\n')
        for seller in batch:
            self.stdout.write(f'  {seller.email:<40} {seller.brand_name or "-":<28} joined {seller.created_at:%d %b %Y}')

        if not opts['send']:
            self.stdout.write(self.style.WARNING('\nDry run: nothing was sent. Add --send to send these.'))
            return
        self._send(batch, total, opts['pause'])

    def _preview(self, address):
        try:
            validate_email(address)
        except ValidationError:
            raise CommandError(f'"{address}" is not a valid email address.')
        # If the address belongs to an account, preview with that person's real name
        # and store so it looks exactly like what they would get.
        user = User.objects.filter(email__iexact=address).first()
        send_create_product_reminder_email(
            to_email=address,
            seller_name=(user.full_name if user else '') or 'Ada Obi',
            brand_name=(user.brand_name if user and user.brand_name else "Ada's Studio"),
            brand_slug=(user.brand_slug if user and user.brand_slug else 'adas-studio'),
            test=True,
        )
        self.stdout.write(self.style.SUCCESS(f'Preview sent to {address}. Nobody was marked as reminded.'))

    def _send(self, batch, total, pause):
        sent = failed = in_a_row = 0
        for seller in batch:
            try:
                send_create_product_reminder_email(
                    to_email=seller.email, seller_name=seller.full_name,
                    brand_name=seller.brand_name or '', brand_slug=seller.brand_slug or '',
                )
            except Exception as exc:  # noqa: BLE001 - any send failure just means "not reminded yet"
                failed += 1
                in_a_row += 1
                self.stderr.write(self.style.ERROR(f'  FAILED {seller.email}: {exc}'))
                if in_a_row >= MAX_CONSECUTIVE_FAILURES:
                    self.stderr.write(self.style.ERROR(
                        f'Stopping after {MAX_CONSECUTIVE_FAILURES} failures in a row. '
                        'Check the email service or daily quota, then run again.'))
                    break
                continue
            in_a_row = 0
            sent += 1
            # update() so a reminder never triggers User.save() side effects.
            User.objects.filter(pk=seller.pk).update(product_reminder_sent_at=timezone.now())
            self.stdout.write(f'  sent  {seller.email}')
            if pause:
                time.sleep(pause)
        remaining = max(total - sent, 0)
        self.stdout.write(self.style.SUCCESS(
            f'\nDone: {sent} sent, {failed} failed. {remaining} seller(s) still have an empty store and no reminder yet.'))
