"""
Tests for the payment webhook and fulfilment.

The webhook is the security-critical endpoint: it is unauthenticated by
necessity and, if it can be forged, grants products for free and credits
seller earnings that turn into real payouts. These tests pin the two defences
(signature + provider re-verification) and the idempotency guard.

Provider verification is mocked so nothing hits the network and the "provider
says X" cases are deterministic.
"""

import hashlib
import hmac
import json
from decimal import Decimal
from unittest.mock import patch, Mock

from django.core.cache import cache
from django.test import TestCase, override_settings

from core.test_factories import make_payment, make_user, make_product, make_seller
from users.models import BankDetail, User
from .models import Payment, UserLibrary, PayoutRequest
from .services import FlutterwaveService

PAYSTACK_KEY = 'sk_test_webhook_key'
FLW_HASH = 'test-flutterwave-secret-hash'


def paystack_sig(raw_body, key=PAYSTACK_KEY):
    return hmac.new(key.encode(), raw_body, hashlib.sha512).hexdigest()


@override_settings(
    PAYSTACK_SECRET_KEY=PAYSTACK_KEY,
    FLUTTERWAVE_SECRET_HASH=FLW_HASH,
)
class PaymentWebhookSecurityTests(TestCase):
    def setUp(self):
        cache.clear()  # webhook is throttled; don't let state leak between tests
        self.url = '/api/payments/webhook/'
        self.payment = make_payment(amount='5000.00', payment_provider='paystack')

    def _post(self, body, **headers):
        return self.client.post(
            self.url, data=json.dumps(body),
            content_type='application/json', **headers,
        )

    def assert_not_fulfilled(self):
        self.payment.refresh_from_db()
        self.assertNotEqual(self.payment.status, Payment.PaymentStatus.SUCCESS)
        self.assertEqual(UserLibrary.objects.filter(user=self.payment.user).count(), 0)

    # --- the original exploit -------------------------------------------
    def test_unsigned_forged_webhook_is_rejected(self):
        res = self._post({'data': {'reference': self.payment.reference, 'status': 'success'}})
        self.assertEqual(res.status_code, 401)
        self.assert_not_fulfilled()

    def test_wrong_paystack_signature_rejected(self):
        body = {'data': {'reference': self.payment.reference, 'status': 'success'}}
        res = self._post(body, HTTP_X_PAYSTACK_SIGNATURE='deadbeef')
        self.assertEqual(res.status_code, 401)
        self.assert_not_fulfilled()

    def test_wrong_flutterwave_hash_rejected(self):
        p = make_payment(amount='5000.00', payment_provider='flutterwave')
        res = self._post({'tx_ref': p.reference, 'status': 'successful'},
                         HTTP_VERIF_HASH='not-the-hash')
        self.assertEqual(res.status_code, 401)
        p.refresh_from_db()
        self.assertNotEqual(p.status, Payment.PaymentStatus.SUCCESS)

    # --- signed, but the body is still never trusted --------------------
    @patch('apps.payments.views.PaystackService.verify_payment')
    def test_valid_signature_but_provider_says_unpaid(self, mock_verify):
        mock_verify.return_value = {'data': {'status': 'failed', 'amount': 500000}}
        body = {'data': {'reference': self.payment.reference, 'status': 'success'}}
        raw = json.dumps(body).encode()
        res = self._post(body, HTTP_X_PAYSTACK_SIGNATURE=paystack_sig(raw))
        self.assertEqual(res.status_code, 200)  # acknowledged, but nothing granted
        self.assert_not_fulfilled()

    @patch('apps.payments.views.PaystackService.verify_payment')
    def test_amount_tampering_is_rejected(self, mock_verify):
        # Provider confirms success but for a DIFFERENT amount than the record.
        mock_verify.return_value = {'data': {'status': 'success', 'amount': 100}}  # 1 NGN in kobo
        body = {'data': {'reference': self.payment.reference, 'status': 'success'}}
        raw = json.dumps(body).encode()
        res = self._post(body, HTTP_X_PAYSTACK_SIGNATURE=paystack_sig(raw))
        self.assertEqual(res.status_code, 409)
        self.assert_not_fulfilled()

    @patch('apps.payments.views.PaystackService.verify_payment')
    def test_valid_signature_and_provider_confirms_grants_product(self, mock_verify):
        # 5000 NGN == 500000 kobo
        mock_verify.return_value = {'data': {'status': 'success', 'amount': 500000}}
        body = {'data': {'reference': self.payment.reference, 'status': 'success'}}
        raw = json.dumps(body).encode()
        res = self._post(body, HTTP_X_PAYSTACK_SIGNATURE=paystack_sig(raw))
        self.assertEqual(res.status_code, 200)
        self.payment.refresh_from_db()
        self.assertEqual(self.payment.status, Payment.PaymentStatus.SUCCESS)
        self.assertEqual(UserLibrary.objects.filter(user=self.payment.user).count(), 1)


class ProcessPaymentIdempotencyTests(TestCase):
    def test_processing_twice_does_not_duplicate_library_entries(self):
        from .services import PaymentService
        payment = make_payment(amount='2000.00')

        PaymentService.process_successful_payment(payment)
        first = UserLibrary.objects.filter(user=payment.user).count()

        PaymentService.process_successful_payment(payment)
        second = UserLibrary.objects.filter(user=payment.user).count()

        self.assertEqual(first, 1)
        self.assertEqual(second, 1)  # retry granted nothing extra

    def test_already_successful_payment_is_left_alone(self):
        from .services import PaymentService
        payment = make_payment(status=Payment.PaymentStatus.SUCCESS)
        # Should return without creating anything, not raise.
        PaymentService.process_successful_payment(payment)
        self.assertEqual(UserLibrary.objects.filter(user=payment.user).count(), 0)


def _bank_for(seller):
    return BankDetail.objects.create(
        user=seller, bank_code='044', bank_name='Access Bank',
        account_number='0690000031', account_name='Test Seller',
    )


def _flw_transfer_response(transfer_id=999, accepted=True):
    resp = Mock()
    resp.ok = accepted
    resp.content = b'{"status": "success"}'
    resp.json.return_value = (
        {'status': 'success', 'data': {'id': transfer_id, 'status': 'NEW'}}
        if accepted else
        {'status': 'error', 'message': 'Invalid account'}
    )
    return resp


class PayoutInitiationTests(TestCase):
    """Approving a payout initiates a Flutterwave transfer — it must move to
    'processing' (never 'completed' here), be idempotent, and fail cleanly."""

    def setUp(self):
        # The seller bears the fee: mock the fee lookup so tests never hit the
        # network, and so we can assert we send (amount - fee).
        fee_patch = patch.object(FlutterwaveService, 'get_transfer_fee', return_value=Decimal('10.00'))
        fee_patch.start()
        self.addCleanup(fee_patch.stop)
        self.seller = make_seller()
        self.payout = PayoutRequest.objects.create(
            seller=self.seller, amount=Decimal('1000.00'),
            bank_details=_bank_for(self.seller), status='pending',
        )

    @patch('apps.payments.services.requests.post')
    def test_initiates_and_moves_to_processing(self, mock_post):
        mock_post.return_value = _flw_transfer_response(transfer_id=555)
        ok = FlutterwaveService().process_seller_payout(self.payout)
        self.assertTrue(ok)
        self.payout.refresh_from_db()
        self.assertEqual(self.payout.status, 'processing')   # NOT completed
        self.assertEqual(self.payout.flutterwave_transfer_id, '555')
        self.assertTrue(self.payout.transfer_reference)
        # Seller pays the fee: we send amount - fee = 1000 - 10 = 990.
        self.assertEqual(mock_post.call_args.kwargs['json']['amount'], 990.0)

    @patch('apps.payments.services.requests.post')
    def test_second_send_is_a_noop(self, mock_post):
        mock_post.return_value = _flw_transfer_response()
        FlutterwaveService().process_seller_payout(self.payout)  # -> processing
        mock_post.reset_mock()
        again = FlutterwaveService().process_seller_payout(self.payout)
        self.assertFalse(again)
        mock_post.assert_not_called()                           # never sent twice

    @patch('apps.payments.services.requests.post')
    def test_rejected_transfer_marks_failed(self, mock_post):
        mock_post.return_value = _flw_transfer_response(accepted=False)
        ok = FlutterwaveService().process_seller_payout(self.payout)
        self.assertFalse(ok)
        self.payout.refresh_from_db()
        self.assertEqual(self.payout.status, 'failed')


class PayoutBalanceReservationTests(TestCase):
    """In-flight payouts (pending/processing) reserve the balance so a seller
    can't request two payouts against the same funds; a failed one releases."""

    def test_in_flight_reserved_failed_released(self):
        seller = make_seller()
        bank = _bank_for(seller)
        PayoutRequest.objects.create(seller=seller, amount=Decimal('500'), bank_details=bank, status='pending')
        PayoutRequest.objects.create(seller=seller, amount=Decimal('300'), bank_details=bank, status='processing')
        PayoutRequest.objects.create(seller=seller, amount=Decimal('200'), bank_details=bank, status='failed')
        FlutterwaveService().update_seller_earnings(seller)
        self.assertEqual(seller.earnings.total_payouts, Decimal('800'))  # 500+300; failed excluded


@override_settings(FLUTTERWAVE_SECRET_HASH=FLW_HASH)
class PayoutTransferWebhookTests(TestCase):
    """The transfer webhook is what actually completes/fails a payout — signed,
    idempotent, and it releases funds on failure."""

    def setUp(self):
        cache.clear()  # webhook is throttled
        self.seller = make_seller()
        self.payout = PayoutRequest.objects.create(
            seller=self.seller, amount=Decimal('1000'), bank_details=_bank_for(self.seller),
            status='processing', transfer_reference='DARRA-PO-1-abc123',
            flutterwave_transfer_id='999',
        )

    def _post(self, body, **headers):
        return self.client.post('/api/payments/webhook/', data=json.dumps(body),
                                content_type='application/json', **headers)

    def _body(self, status='SUCCESSFUL', ref='DARRA-PO-1-abc123'):
        return {'event': 'transfer.completed',
                'data': {'id': 999, 'reference': ref, 'status': status, 'complete_message': 'ok'}}

    def test_bad_hash_rejected(self):
        res = self._post(self._body(), HTTP_VERIF_HASH='wrong')
        self.assertEqual(res.status_code, 401)
        self.payout.refresh_from_db()
        self.assertEqual(self.payout.status, 'processing')

    def test_successful_marks_completed(self):
        res = self._post(self._body('SUCCESSFUL'), HTTP_VERIF_HASH=FLW_HASH)
        self.assertEqual(res.status_code, 200)
        self.payout.refresh_from_db()
        self.assertEqual(self.payout.status, 'completed')

    def test_failed_marks_failed(self):
        res = self._post(self._body('FAILED'), HTTP_VERIF_HASH=FLW_HASH)
        self.assertEqual(res.status_code, 200)
        self.payout.refresh_from_db()
        self.assertEqual(self.payout.status, 'failed')

    def test_duplicate_is_ignored(self):
        self.payout.status = 'completed'
        self.payout.save()
        res = self._post(self._body('FAILED'), HTTP_VERIF_HASH=FLW_HASH)
        self.assertEqual(res.status_code, 200)
        self.payout.refresh_from_db()
        self.assertEqual(self.payout.status, 'completed')  # a final state never flips

    def test_unknown_reference_is_acknowledged(self):
        res = self._post(self._body(ref='does-not-exist'), HTTP_VERIF_HASH=FLW_HASH)
        self.assertEqual(res.status_code, 200)


class PayoutSyncStatusTests(TestCase):
    """sync_payout_status reconciles a stuck 'processing' payout against
    Flutterwave — the one-click fix for a missed webhook."""

    def setUp(self):
        self.seller = make_seller()
        self.payout = PayoutRequest.objects.create(
            seller=self.seller, amount=Decimal('1000'), bank_details=_bank_for(self.seller),
            status='processing', flutterwave_transfer_id='999',
            transfer_reference='DARRA-PO-1-abc',
        )

    def _resp(self, status):
        m = Mock(); m.content = b'{}'
        m.json.return_value = {'data': {'status': status, 'complete_message': 'x'}}
        return m

    @patch('apps.payments.services.requests.get')
    def test_successful_marks_completed(self, mock_get):
        mock_get.return_value = self._resp('SUCCESSFUL')
        self.assertEqual(FlutterwaveService().sync_payout_status(self.payout), 'completed')
        self.payout.refresh_from_db()
        self.assertEqual(self.payout.status, 'completed')

    @patch('apps.payments.services.requests.get')
    def test_failed_marks_failed(self, mock_get):
        mock_get.return_value = self._resp('FAILED')
        self.assertEqual(FlutterwaveService().sync_payout_status(self.payout), 'failed')

    @patch('apps.payments.services.requests.get')
    def test_already_final_is_a_noop(self, mock_get):
        self.payout.status = 'completed'
        self.payout.save()
        FlutterwaveService().sync_payout_status(self.payout)
        mock_get.assert_not_called()   # never re-queries a final payout


# ──────────────────────────────────────────────────────────────────────────
# Offline (staff-issued) tickets
# ──────────────────────────────────────────────────────────────────────────
import shutil
import tempfile

from django.core import mail
from django.test import Client
from django.urls import reverse

from apps.events.fast_models import FastEventTicket
from apps.payments import offline
from apps.payments.models import Purchase, SellerCommission, SellerEarnings
from core.test_factories import make_event, make_superuser
from products.models import TicketTier

_MEDIA = tempfile.mkdtemp(prefix='darra-test-media-')


from django.core.mail.backends.locmem import EmailBackend as _LocmemBackend


class FailForBadAddress(_LocmemBackend):
    """Delivers everything except mail addressed to bad@example.com."""

    def send_messages(self, messages):
        if any('bad@example.com' in m.recipients() for m in messages):
            raise ConnectionError('mailbox does not exist')
        return super().send_messages(messages)



def tearDownModule():
    shutil.rmtree(_MEDIA, ignore_errors=True)


@override_settings(MEDIA_ROOT=_MEDIA)
class OfflineTicketBase(TestCase):
    def setUp(self):
        cache.clear()
        self.seller = make_seller()
        self.event = make_event(
            owner=self.seller, title='Taraba Social Media Festival',
            tiers=[('VIP', 20000, 5), ('Regular', 5000, 10)],
        )
        self.vip = self.event.ticket_tiers.get(name='VIP')
        self.regular = self.event.ticket_tiers.get(name='Regular')
        self.staff = make_superuser()

    def issue(self, **kw):
        tier = kw.pop('tier', self.vip)
        quantity = kw.pop('quantity', 1)
        args = dict(product=self.event, lines=[(tier, quantity)], buyer_name='Amina Bello',
                    buyer_email='amina@example.com', method='transfer', note='GTB ref 12345', issued_by=self.staff)
        args.update(kw)
        return offline.issue_offline_tickets(**args)


class OfflineIssueTests(OfflineTicketBase):
    def test_issues_a_complete_ticket_set(self):
        r = self.issue(quantity=3)

        self.assertEqual(len(r.tickets), 3)
        self.assertEqual(r.payment.payment_provider, 'offline')
        self.assertEqual(r.payment.status, 'success')
        self.assertTrue(r.payment.reference.startswith('OFFLINE-'))
        self.assertEqual(r.payment.issued_by, self.staff)
        self.assertEqual(r.payment.offline_note, 'GTB ref 12345')
        # Price defaults to tier price x quantity.
        self.assertEqual(r.payment.amount, Decimal('60000.00'))
        self.assertEqual(r.purchase.unit_price, Decimal('20000.00'))
        # One library entry and one QR-coded PNG ticket per seat, like an online buy.
        self.assertEqual(UserLibrary.objects.filter(user=r.user, product=self.event).count(), 3)
        self.assertEqual(FastEventTicket.objects.filter(purchase=r.purchase).count(), 3)
        for t in r.tickets:
            self.assertTrue(t.ticket_png)
        # The seats come off sale.
        self.vip.refresh_from_db()
        self.assertEqual(self.vip.quantity_sold, 3)
        self.assertEqual(self.vip.remaining_quantity, 2)

    def test_never_touches_seller_earnings(self):
        self.issue(quantity=2)
        self.assertEqual(SellerCommission.objects.count(), 0)
        self.assertFalse(SellerEarnings.objects.filter(seller=self.seller).exists())

    def test_custom_amount_is_recorded(self):
        r = self.issue(quantity=2, amount=Decimal('35000'))
        self.assertEqual(r.payment.amount, Decimal('35000.00'))
        self.assertEqual(r.purchase.unit_price, Decimal('17500.00'))

    def test_complimentary_is_free_and_needs_a_reason(self):
        with self.assertRaises(offline.OfflineIssueError):
            self.issue(method='complimentary', note='')
        r = self.issue(method='complimentary', note='Influencer guest', amount=Decimal('9999'))
        self.assertEqual(r.payment.amount, Decimal('0.00'))
        self.assertEqual(r.purchase.total_price, Decimal('0.00'))

    def test_cannot_oversell_and_creates_nothing_when_it_fails(self):
        with self.assertRaises(offline.OfflineIssueError) as ctx:
            self.issue(quantity=6)   # only 5 VIP exist
        self.assertIn('Only 5', str(ctx.exception))
        self.assertEqual(Payment.objects.filter(payment_provider='offline').count(), 0)
        self.assertEqual(FastEventTicket.objects.count(), 0)
        self.vip.refresh_from_db()
        self.assertEqual(self.vip.quantity_sold, 0)

    def test_respects_tickets_already_sold_online(self):
        TicketTier.objects.filter(pk=self.vip.pk).update(quantity_sold=4)
        self.issue(quantity=1)
        with self.assertRaises(offline.OfflineIssueError):
            self.issue(quantity=1, buyer_email='other@example.com')

    def test_rejects_inactive_tier_foreign_tier_and_non_events(self):
        TicketTier.objects.filter(pk=self.vip.pk).update(is_active=False)
        with self.assertRaises(offline.OfflineIssueError):
            self.issue()
        other = make_event(tiers=[('Gold', 1000, 5)]).ticket_tiers.get()
        with self.assertRaises(offline.OfflineIssueError):
            self.issue(tier=other)
        with self.assertRaises(offline.OfflineIssueError):
            self.issue(product=make_product(owner=self.seller), tier=self.regular)

    def test_quantity_limits(self):
        for bad in (0, -1, offline.MAX_TICKETS_PER_ISSUE + 1):
            with self.assertRaises(offline.OfflineIssueError):
                self.issue(quantity=bad, tier=self.regular)

    def test_a_double_click_does_not_issue_twice(self):
        self.issue(tier=self.regular)
        with self.assertRaises(offline.OfflineIssueError) as ctx:
            self.issue(tier=self.regular)
        self.assertIn('just issued', str(ctx.exception))
        self.assertEqual(FastEventTicket.objects.count(), 1)
        # A different buyer, or a different ticket type, is fine.
        self.issue(tier=self.regular, buyer_email='other@example.com')
        self.issue(tier=self.vip)

    def test_new_buyer_gets_an_unclaimed_placeholder_account(self):
        r = self.issue(buyer_email='  Amina@Example.COM ')
        self.assertTrue(r.user_created)
        self.assertEqual(r.user.email, 'amina@example.com')
        self.assertEqual(r.user.full_name, 'Amina Bello')
        self.assertEqual(r.user.user_type, 'buyer')
        self.assertFalse(r.user.is_verified)
        self.assertFalse(r.user.has_usable_password())

    def test_an_existing_account_is_reused_not_changed(self):
        existing = make_user(email='amina@example.com', full_name='Amina B.')
        r = self.issue(buyer_email='AMINA@example.com', buyer_name='Someone Else')
        self.assertFalse(r.user_created)
        self.assertEqual(r.user.pk, existing.pk)
        existing.refresh_from_db()
        self.assertEqual(existing.full_name, 'Amina B.')
        self.assertTrue(existing.has_usable_password())


class OfflineMultiTypeTests(OfflineTicketBase):
    """One buyer, several ticket types (e.g. 1 VIP + 2 Regular): one payment, one email."""

    def mix(self, **kw):
        return self.issue(lines=[(self.vip, 1), (self.regular, 2)], **kw)

    def test_several_types_become_one_payment_with_a_purchase_per_type(self):
        r = self.mix()
        self.assertEqual(Payment.objects.filter(payment_provider='offline').count(), 1)
        self.assertEqual(len(r.purchases), 2)
        self.assertEqual(len(r.tickets), 3)
        self.assertEqual(r.summary, '2 × Regular, 1 × VIP')          # cheapest first
        # Price defaults to each type's price x quantity, adding up on the payment.
        self.assertEqual(r.payment.amount, Decimal('30000.00'))
        by_tier = {p.selected_ticket_tier_id: p for p in r.purchases}
        self.assertEqual(by_tier[self.vip.pk].total_price, Decimal('20000.00'))
        self.assertEqual(by_tier[self.regular.pk].total_price, Decimal('10000.00'))
        self.assertEqual(by_tier[self.regular.pk].unit_price, Decimal('5000.00'))
        # One library entry per ticket, and both types come off sale.
        self.assertEqual(UserLibrary.objects.filter(user=r.user, product=self.event).count(), 3)
        self.vip.refresh_from_db(); self.regular.refresh_from_db()
        self.assertEqual((self.vip.quantity_sold, self.regular.quantity_sold), (1, 2))
        self.assertEqual(SellerCommission.objects.count(), 0)

    def test_everything_goes_out_in_one_email_with_all_the_tickets(self):
        r = self.mix()
        self.assertTrue(offline.email_offline_tickets(r.payment))
        self.assertEqual(len(mail.outbox), 1)
        msg = mail.outbox[0]
        self.assertEqual(msg.to, ['amina@example.com'])
        pngs = [a for a in msg.attachments if a[1].startswith(b'\x89PNG')]
        self.assertEqual(len(pngs), 3)
        self.assertEqual(len({a[0] for a in pngs}), 3)                # three different tickets
        self.assertIn('3 (2 × Regular, 1 × VIP)', msg.body)
        self.assertIn('₦30000', msg.body.replace('&#8358;', '₦').replace('&#x20A6;', '₦'))

    def test_a_single_type_email_has_no_breakdown(self):
        r = self.issue(quantity=2)
        offline.email_offline_tickets(r.payment)
        self.assertNotIn('×', mail.outbox[0].body)

    def test_a_custom_total_is_shared_across_types_and_adds_up_exactly(self):
        r = self.mix(amount=Decimal('25000.01'))
        self.assertEqual(r.payment.amount, Decimal('25000.01'))
        self.assertEqual(sum(p.total_price for p in r.purchases), Decimal('25000.01'))
        # Shared in proportion to list price: VIP (20,000) gets 2x Regular (10,000).
        by_tier = {p.selected_ticket_tier_id: p.total_price for p in r.purchases}
        self.assertEqual(by_tier[self.regular.pk], Decimal('8333.34'))
        self.assertEqual(by_tier[self.vip.pk], Decimal('16666.67'))

    def test_complimentary_mix_is_free_everywhere(self):
        r = self.mix(method='complimentary', note='Organiser family')
        self.assertEqual(r.payment.amount, Decimal('0.00'))
        self.assertTrue(all(p.total_price == 0 and p.unit_price == 0 for p in r.purchases))
        self.assertEqual(len(r.tickets), 3)

    def test_a_shortfall_on_one_type_issues_nothing_for_any_type(self):
        with self.assertRaises(offline.OfflineIssueError) as ctx:
            self.issue(lines=[(self.regular, 2), (self.vip, 6)])        # only 5 VIP
        self.assertIn('VIP', str(ctx.exception))
        self.assertEqual(Payment.objects.filter(payment_provider='offline').count(), 0)
        self.assertEqual(FastEventTicket.objects.count(), 0)
        self.vip.refresh_from_db(); self.regular.refresh_from_db()
        self.assertEqual((self.vip.quantity_sold, self.regular.quantity_sold), (0, 0))

    def test_repeating_a_type_merges_and_empty_lines_are_ignored(self):
        r = self.issue(lines=[(self.vip, 1), (self.vip, 1), (self.regular, 0)])
        self.assertEqual(len(r.purchases), 1)
        self.assertEqual(r.purchases[0].quantity, 2)
        with self.assertRaises(offline.OfflineIssueError):
            self.issue(lines=[(self.vip, 0), (self.regular, 0)], buyer_email='x@example.com')

    def test_the_total_across_types_is_capped(self):
        with self.assertRaises(offline.OfflineIssueError):
            self.issue(lines=[(self.regular, 30), (self.vip, 30)])

    def test_a_double_click_of_the_same_mix_is_stopped_but_a_different_mix_is_not(self):
        self.mix()
        with self.assertRaises(offline.OfflineIssueError):
            self.mix()
        self.issue(lines=[(self.vip, 1), (self.regular, 3)])           # different mix: fine

    def test_voiding_a_mix_frees_every_type_and_clears_the_library(self):
        r = self.mix()
        self.assertEqual(offline.void_offline_payment(r.payment), 3)
        self.vip.refresh_from_db(); self.regular.refresh_from_db()
        self.assertEqual((self.vip.quantity_sold, self.regular.quantity_sold), (0, 0))
        self.assertEqual(UserLibrary.objects.filter(user=r.user).count(), 0)

    def test_every_ticket_in_a_mix_scans_in_once(self):
        from rest_framework.test import APIClient
        api = APIClient(); api.force_authenticate(self.seller)
        r = self.mix()
        for t in r.tickets:
            self.assertEqual(api.post(f'/api/events/verify/{t.ticket_id}/').status_code, 200)
        self.assertEqual(api.post(f'/api/events/verify/{r.tickets[0].ticket_id}/').status_code, 400)


class OfflineEmailTests(OfflineTicketBase):
    def test_email_goes_to_the_buyer_with_one_qr_png_per_ticket(self):
        r = self.issue(quantity=2)
        self.assertTrue(offline.email_offline_tickets(r.payment))

        self.assertEqual(len(mail.outbox), 1)
        msg = mail.outbox[0]
        self.assertEqual(msg.to, ['amina@example.com'])
        self.assertIn('Taraba Social Media Festival', msg.subject)
        pngs = [a for a in msg.attachments if a[0].startswith('ticket_') and a[0].endswith('.png')]
        self.assertEqual(len(pngs), 2)
        for _name, content, mimetype in pngs:
            self.assertEqual(mimetype, 'image/png')
            self.assertTrue(content.startswith(b'\x89PNG'))
        self.assertIn(r.payment.reference, msg.body)

    def test_a_new_buyer_is_invited_to_claim_their_account(self):
        r = self.issue()
        offline.email_offline_tickets(r.payment)
        body = mail.outbox[0].body
        self.assertIn('Create my account', body)
        self.assertIn('amina@example.com', body)
        self.assertNotIn('Go to my library', body)

    def test_an_existing_account_gets_the_library_link_instead(self):
        make_user(email='amina@example.com')
        r = self.issue()
        offline.email_offline_tickets(r.payment)
        body = mail.outbox[0].body
        self.assertIn('Go to my library', body)
        self.assertNotIn('Create my account', body)

    def test_free_tickets_say_complimentary(self):
        r = self.issue(method='complimentary', note='Guest')
        offline.email_offline_tickets(r.payment)
        self.assertIn('Complimentary', mail.outbox[0].body)

    def test_a_failed_email_is_reported_and_the_tickets_survive(self):
        r = self.issue()
        with override_settings(EMAIL_BACKEND='core.tests.FakePrimary'):
            from core.tests import FakePrimary
            FakePrimary.reset(); FakePrimary.fail = True
            self.assertFalse(offline.email_offline_tickets(r.payment))
        self.assertEqual(FastEventTicket.objects.filter(purchase__payment=r.payment).count(), 1)
        # ...and the retry works.
        self.assertTrue(offline.email_offline_tickets(r.payment))
        self.assertEqual(len(mail.outbox), 1)


class OfflineCopyEmailTests(OfflineTicketBase):
    """The buyer plus other addresses (organiser, a friend) that just get a copy."""

    def attachments(self, msg):
        return [a for a in msg.attachments if a[1].startswith(b'\x89PNG')]

    def test_every_address_gets_the_tickets_and_copies_are_worded_as_copies(self):
        r = self.issue(quantity=2, copy_emails=['organiser@example.com', 'friend@example.com'])
        outcome = offline.email_offline_tickets(r.payment)

        self.assertTrue(outcome)
        self.assertEqual(sorted(outcome.sent), ['amina@example.com', 'friend@example.com', 'organiser@example.com'])
        self.assertEqual(len(mail.outbox), 3)
        by_to = {m.to[0]: m for m in mail.outbox}
        # Same two QR tickets in every inbox.
        for m in by_to.values():
            self.assertEqual(len(self.attachments(m)), 2)
        # The buyer is invited to claim the account; copies are told whose tickets these are.
        self.assertIn('Create my account', by_to['amina@example.com'].body)
        copy = by_to['organiser@example.com'].body
        self.assertIn('copy of these tickets', copy)
        self.assertIn('Amina Bello', copy)
        self.assertIn('Hi there', copy)
        self.assertNotIn('Create my account', copy)
        self.assertNotIn('Go to my library', copy)

    def test_copies_are_cleaned_and_never_include_the_buyer_twice(self):
        r = self.issue(copy_emails=[' Organiser@Example.com ', 'AMINA@example.com', 'organiser@example.com', ''])
        self.assertEqual(r.payment.offline_copies, 'organiser@example.com')
        offline.email_offline_tickets(r.payment)
        self.assertEqual(len(mail.outbox), 2)

    def test_copies_create_no_accounts(self):
        before = User.objects.count()
        self.issue(copy_emails=['organiser@example.com'])
        # Only the buyer's placeholder account (plus none for the copy).
        self.assertEqual(User.objects.count(), before + 1)
        self.assertFalse(User.objects.filter(email='organiser@example.com').exists())

    def test_one_bad_address_does_not_stop_the_others_and_is_named(self):
        r = self.issue(copy_emails=['bad@example.com', 'organiser@example.com'])
        with override_settings(EMAIL_BACKEND='apps.payments.tests.FailForBadAddress'):
            outcome = offline.email_offline_tickets(r.payment)
        self.assertFalse(outcome)
        self.assertEqual(outcome.failed, ['bad@example.com'])
        self.assertEqual(sorted(outcome.sent), ['amina@example.com', 'organiser@example.com'])
        self.assertEqual(sorted(m.to[0] for m in mail.outbox), ['amina@example.com', 'organiser@example.com'])

    def test_resend_reaches_the_copies_too(self):
        r = self.issue(copy_emails=['organiser@example.com'])
        offline.email_offline_tickets(r.payment)
        mail.outbox.clear()
        offline.email_offline_tickets(r.payment)
        self.assertEqual(sorted(m.to[0] for m in mail.outbox), ['amina@example.com', 'organiser@example.com'])

    def test_a_sale_with_no_copies_behaves_as_before(self):
        r = self.issue()
        outcome = offline.email_offline_tickets(r.payment)
        self.assertTrue(outcome)
        self.assertEqual(outcome.sent, ['amina@example.com'])
        self.assertEqual(r.payment.offline_copies, '')


class OfflineVoidAndGateTests(OfflineTicketBase):
    def setUp(self):
        super().setUp()
        from rest_framework.test import APIClient
        self.api = APIClient()
        self.api.force_authenticate(self.seller)

    def scan(self, ticket):
        return self.api.post(f'/api/events/verify/{ticket.ticket_id}/')

    def test_an_offline_ticket_scans_in_once_at_the_gate(self):
        r = self.issue()
        first = self.scan(r.tickets[0])
        self.assertEqual(first.status_code, 200, first.content)
        second = self.scan(r.tickets[0])
        self.assertEqual(second.status_code, 400)
        self.assertEqual(second.json()['error'], 'Ticket already used')

    def test_voiding_stops_the_ticket_frees_the_seats_and_clears_the_library(self):
        r = self.issue(quantity=2)
        self.assertEqual(offline.void_offline_payment(r.payment), 2)

        r.payment.refresh_from_db()
        self.assertEqual(r.payment.status, 'cancelled')
        self.vip.refresh_from_db()
        self.assertEqual(self.vip.quantity_sold, 0)
        self.assertEqual(UserLibrary.objects.filter(purchase=r.purchase).count(), 0)
        res = self.scan(r.tickets[0])
        self.assertEqual(res.status_code, 400)
        self.assertEqual(res.json()['error'], 'Ticket cancelled')
        # A second void is a no-op, not a double refund of the seats.
        self.assertEqual(offline.void_offline_payment(r.payment), 0)
        self.vip.refresh_from_db()
        self.assertEqual(self.vip.quantity_sold, 0)

    def test_only_offline_payments_can_be_voided(self):
        online = make_payment(status=Payment.PaymentStatus.SUCCESS)
        self.assertEqual(offline.void_offline_payment(online), 0)
        online.refresh_from_db()
        self.assertEqual(online.status, 'success')

    def test_the_organiser_sees_offline_buyers_in_their_orders_but_earns_nothing(self):
        self.issue(quantity=2)
        res = self.api.get('/api/products/orders/')
        self.assertEqual(res.status_code, 200)
        self.assertEqual(len(res.json()), 1)
        earnings = self.api.get('/api/payments/seller/earnings/')
        self.assertEqual(earnings.status_code, 200, earnings.content)
        self.assertEqual(Decimal(str(earnings.json()['available_balance'])), Decimal('0'))


class OfflineAdminTests(OfflineTicketBase):
    def setUp(self):
        super().setUp()
        self.client = Client()
        self.client.force_login(self.staff)
        self.url = reverse('admin:events_offlineticket_issue')

    def form(self, **kw):
        data = {'event': str(self.event.pk), f'qty_{self.vip.pk}': '2', f'qty_{self.regular.pk}': '0',
                'buyer_name': 'Amina Bello', 'buyer_email': 'amina@example.com', 'method': 'transfer',
                'amount_paid': '', 'note': 'GTB 1', 'send_email': 'on'}
        data.update(kw)
        return data

    def test_with_one_event_on_sale_the_page_shows_its_ticket_types_straight_away(self):
        res = self.client.get(self.url)
        self.assertEqual(res.status_code, 200)
        self.assertContains(res, 'Taraba Social Media Festival')
        self.assertContains(res, f'name="qty_{self.vip.pk}"')
        self.assertContains(res, f'name="qty_{self.regular.pk}"')
        self.assertContains(res, '20,000')
        self.assertContains(res, 'several ticket types at once')

    def test_with_several_events_you_choose_the_event_first(self):
        other = make_event(title='Some Other Event', tiers=[('Gold', 1000, 5)])
        res = self.client.get(self.url)
        self.assertContains(res, 'Taraba Social Media Festival')
        self.assertContains(res, 'Some Other Event')
        self.assertNotContains(res, 'name="qty_')                      # nothing until an event is chosen
        res = self.client.get(self.url + f'?event={self.event.pk}')
        self.assertContains(res, f'name="qty_{self.vip.pk}"')
        self.assertNotContains(res, f'name="qty_{other.ticket_tiers.get().pk}"')
        self.assertContains(res, 'Issue tickets')

    def test_sold_out_and_inactive_types_are_not_offered(self):
        TicketTier.objects.filter(pk=self.vip.pk).update(quantity_sold=5)
        res = self.client.get(self.url)
        self.assertNotContains(res, f'name="qty_{self.vip.pk}"')
        self.assertContains(res, f'name="qty_{self.regular.pk}"')
        TicketTier.objects.filter(pk=self.regular.pk).update(is_active=False)
        res = self.client.get(self.url)
        self.assertContains(res, 'No event has tickets on sale')

    def test_issuing_several_types_at_once_makes_one_sale_and_one_email(self):
        data = self.form(**{f'qty_{self.vip.pk}': '1', f'qty_{self.regular.pk}': '2'})
        res = self.client.post(self.url, data, follow=True)
        self.assertEqual(Payment.objects.filter(payment_provider='offline').count(), 1)
        self.assertEqual(FastEventTicket.objects.count(), 3)
        self.assertEqual(len(mail.outbox), 1)
        self.assertEqual(len([a for a in mail.outbox[0].attachments if a[1].startswith(b'\x89PNG')]), 3)
        self.assertContains(res, 'Issued 3 tickets (2 × Regular, 1 × VIP) for Taraba Social Media Festival')
        # The list shows it as one row.
        lst = self.client.get(reverse('admin:events_offlineticket_changelist'))
        self.assertContains(lst, '2 × Regular, 1 × VIP')
        self.assertContains(lst, '₦30,000.00')

    def test_issuing_creates_tickets_emails_the_buyer_and_confirms(self):
        res = self.client.post(self.url, self.form(), follow=True)
        self.assertEqual(res.status_code, 200)
        self.assertEqual(FastEventTicket.objects.count(), 2)
        self.assertEqual(len(mail.outbox), 1)
        self.assertEqual(mail.outbox[0].to, ['amina@example.com'])
        self.assertContains(res, 'Issued 2 tickets (2 × VIP) for Taraba Social Media Festival and emailed them to amina@example.com')
        # Back on the form for the next buyer, same event selected.
        self.assertContains(res, 'Issue offline tickets')
        self.assertContains(res, f'<option value="{self.event.pk}" selected>')
        payment = Payment.objects.get(payment_provider='offline')
        self.assertEqual(payment.issued_by, self.staff)

    def test_not_emailing_is_allowed(self):
        data = self.form(); data.pop('send_email')
        res = self.client.post(self.url, data, follow=True)
        self.assertEqual(len(mail.outbox), 0)
        self.assertContains(res, 'not emailed')
        self.assertEqual(FastEventTicket.objects.count(), 2)

    def test_a_failed_email_still_issues_the_tickets_and_says_how_to_retry(self):
        from core.tests import FakePrimary
        FakePrimary.reset(); FakePrimary.fail = True
        with override_settings(EMAIL_BACKEND='core.tests.FakePrimary'):
            res = self.client.post(self.url, self.form(), follow=True)
        self.assertEqual(FastEventTicket.objects.count(), 2)
        self.assertContains(res, 'email did NOT send')
        self.assertContains(res, 'Resend ticket email')

    def test_bad_input_shows_errors_and_creates_nothing(self):
        for bad in ({'buyer_email': 'not-an-email'}, {'buyer_name': ''}, {f'qty_{self.vip.pk}': '0'},
                    {f'qty_{self.vip.pk}': '-1'}, {'event': ''}, {'method': 'complimentary', 'note': ''}):
            res = self.client.post(self.url, self.form(**bad))
            self.assertEqual(res.status_code, 200)
            self.assertContains(res, 'errorlist')
        self.assertEqual(Payment.objects.filter(payment_provider='offline').count(), 0)
        self.assertEqual(len(mail.outbox), 0)

    def test_overselling_shows_a_plain_message(self):
        res = self.client.post(self.url, self.form(**{f'qty_{self.vip.pk}': '9'}))
        self.assertContains(res, 'Only 5')
        self.assertEqual(FastEventTicket.objects.count(), 0)

    def test_a_double_submit_is_stopped(self):
        self.client.post(self.url, self.form())
        res = self.client.post(self.url, self.form())
        self.assertContains(res, 'just issued')
        self.assertEqual(FastEventTicket.objects.count(), 2)

    def test_only_staff_can_use_it(self):
        anon = Client()
        res = anon.get(self.url)
        self.assertEqual(res.status_code, 302)
        self.assertIn('login', res['Location'])
        seller = Client(); seller.force_login(self.seller)
        self.assertEqual(seller.get(self.url).status_code, 302)   # not staff
        res = seller.post(self.url, self.form())
        self.assertEqual(res.status_code, 302)
        self.assertEqual(FastEventTicket.objects.count(), 0)

    def test_it_has_its_own_tab_with_the_issue_button(self):
        res = self.client.get(reverse('admin:events_offlineticket_changelist'))
        self.assertContains(res, 'Offline tickets')
        self.assertContains(res, 'Issue offline tickets')
        self.assertContains(res, self.url)
        # It is no longer buried in the Payments list.
        pay = self.client.get(reverse('admin:payments_payment_changelist'))
        self.assertNotContains(pay, 'Issue offline tickets')
        # The admin home lists it as its own entry under Events.
        home = self.client.get(reverse('admin:index'))
        self.assertContains(home, reverse('admin:events_offlineticket_changelist'))

    def test_the_tab_lists_only_offline_tickets_with_readable_columns(self):
        r = self.issue(quantity=2)
        online = make_payment(status=Payment.PaymentStatus.SUCCESS)
        free = self.issue(method='complimentary', note='Guest', buyer_email='vip@example.com', tier=self.regular)
        res = self.client.get(reverse('admin:events_offlineticket_changelist'))
        self.assertContains(res, r.payment.reference)
        self.assertContains(res, free.payment.reference)
        self.assertNotContains(res, online.reference)
        self.assertContains(res, 'Taraba Social Media Festival')
        self.assertContains(res, 'amina@example.com')
        self.assertContains(res, '₦40,000.00')
        self.assertContains(res, 'Free')

    def test_a_sale_has_a_read_only_detail_page(self):
        r = self.issue()
        url = reverse('admin:events_offlineticket_change', args=[r.payment.pk])
        res = self.client.get(url)
        self.assertEqual(res.status_code, 200)
        self.assertContains(res, 'GTB ref 12345')
        self.assertNotContains(res, 'name="offline_note"')       # not editable
        self.assertEqual(self.client.post(url, {'offline_note': 'tampered'}).status_code, 403)
        r.payment.refresh_from_db()
        self.assertEqual(r.payment.offline_note, 'GTB ref 12345')

    def test_it_cannot_be_added_or_deleted_by_hand(self):
        r = self.issue()
        self.assertEqual(self.client.get(reverse('admin:events_offlineticket_add')).status_code, 403)
        self.assertEqual(self.client.get(reverse('admin:events_offlineticket_delete', args=[r.payment.pk])).status_code, 403)

    def test_staff_need_the_permission_to_issue_not_just_staff_status(self):
        from django.contrib.auth.models import Permission
        clerk = make_user(is_staff=True)
        view = Permission.objects.get(codename='view_offlineticket')
        clerk.user_permissions.add(view)
        c = Client(); c.force_login(clerk)
        # Can look at the list, but there is no issue button and the form is refused.
        res = c.get(reverse('admin:events_offlineticket_changelist'))
        self.assertEqual(res.status_code, 200)
        self.assertNotContains(res, 'Issue offline tickets')
        self.assertEqual(c.get(self.url).status_code, 403)
        self.assertEqual(c.post(self.url, self.form()).status_code, 403)
        self.assertEqual(FastEventTicket.objects.count(), 0)
        # Granting the permission opens it.
        clerk.user_permissions.add(Permission.objects.get(codename='issue_offlineticket'))
        c2 = Client(); c2.force_login(User.objects.get(pk=clerk.pk))
        self.assertEqual(c2.get(self.url).status_code, 200)

    def test_several_emails_in_the_box_send_to_each_and_say_so(self):
        res = self.client.post(self.url, self.form(buyer_email='amina@example.com, organiser@example.com'), follow=True)
        self.assertEqual(sorted(m.to[0] for m in mail.outbox), ['amina@example.com', 'organiser@example.com'])
        self.assertContains(res, 'emailed them to amina@example.com, organiser@example.com')
        payment = Payment.objects.get(payment_provider='offline')
        self.assertEqual(payment.user.email, 'amina@example.com')          # first is the buyer
        self.assertEqual(payment.offline_copies, 'organiser@example.com')
        detail = self.client.get(reverse('admin:events_offlineticket_change', args=[payment.pk]))
        self.assertContains(detail, 'organiser@example.com')

    def test_other_separators_and_repeats_are_fine(self):
        res = self.client.post(self.url, self.form(buyer_email='amina@example.com;\n organiser@example.com  ORGANISER@example.com'), follow=True)
        self.assertEqual(len(mail.outbox), 2)
        self.assertContains(res, 'Issued 2 tickets')

    def test_a_bad_address_in_the_list_is_named_and_nothing_is_issued(self):
        res = self.client.post(self.url, self.form(buyer_email='amina@example.com, not-an-email'))
        self.assertContains(res, '&quot;not-an-email&quot; is not a valid email address')
        self.assertEqual(Payment.objects.filter(payment_provider='offline').count(), 0)
        self.assertEqual(len(mail.outbox), 0)

    def test_too_many_addresses_are_refused(self):
        many = ', '.join(f'p{i}@example.com' for i in range(6))
        res = self.client.post(self.url, self.form(buyer_email=many))
        self.assertContains(res, 'At most 5 email addresses')
        self.assertEqual(FastEventTicket.objects.count(), 0)

    def test_a_failure_for_one_address_is_named_and_says_who_did_get_it(self):
        with override_settings(EMAIL_BACKEND='apps.payments.tests.FailForBadAddress'):
            res = self.client.post(self.url, self.form(buyer_email='amina@example.com, bad@example.com'), follow=True)
        self.assertEqual(FastEventTicket.objects.count(), 2)               # tickets exist regardless
        self.assertContains(res, 'email did NOT send to bad@example.com')
        self.assertContains(res, 'It did reach amina@example.com')
        self.assertContains(res, 'Resend ticket email')

    def test_the_resend_action_emails_again(self):
        r = self.issue()
        res = self.client.post(reverse('admin:events_offlineticket_changelist'), {
            'action': 'resend_ticket_email', '_selected_action': [r.payment.pk]}, follow=True)
        self.assertEqual(len(mail.outbox), 1)
        self.assertContains(res, 'Emailed the tickets for 1 sale')

    def test_resend_skips_voided_tickets(self):
        r = self.issue()
        offline.void_offline_payment(r.payment)
        res = self.client.post(reverse('admin:events_offlineticket_changelist'), {
            'action': 'resend_ticket_email', '_selected_action': [r.payment.pk]}, follow=True)
        self.assertEqual(len(mail.outbox), 0)
        self.assertContains(res, 'skipped')

    def test_the_void_action_voids_the_sale_and_never_touches_online_payments(self):
        r = self.issue(quantity=2)
        online = make_payment(status=Payment.PaymentStatus.SUCCESS)
        res = self.client.post(reverse('admin:events_offlineticket_changelist'), {
            'action': 'void_tickets', '_selected_action': [r.payment.pk, online.pk]}, follow=True)
        r.payment.refresh_from_db(); online.refresh_from_db()
        self.assertEqual(r.payment.status, 'cancelled')
        self.assertEqual(online.status, 'success')            # not in this tab, so untouched
        self.assertContains(res, 'Voided 2 ticket')
        # Voiding twice is reported, not repeated.
        res = self.client.post(reverse('admin:events_offlineticket_changelist'), {
            'action': 'void_tickets', '_selected_action': [r.payment.pk]}, follow=True)
        self.assertContains(res, 'already voided')
        self.vip.refresh_from_db()
        self.assertEqual(self.vip.quantity_sold, 0)

    def test_the_event_list_action_jumps_to_the_form_with_that_event(self):
        res = self.client.post(reverse('admin:products_product_changelist'), {
            'action': 'issue_offline_tickets', '_selected_action': [self.event.pk]})
        self.assertEqual(res.status_code, 302)
        self.assertEqual(res['Location'], f'{self.url}?event={self.event.pk}')
        # Selecting two, or a non-event, does not redirect.
        res = self.client.post(reverse('admin:products_product_changelist'), {
            'action': 'issue_offline_tickets', '_selected_action': [self.event.pk, make_event().pk]})
        self.assertEqual(res.status_code, 302)
        self.assertNotIn('issue-offline', res['Location'])


# ──────────────────────────────────────────────────────────────────────────
# Bulk offline tickets from a CSV (management command)
# ──────────────────────────────────────────────────────────────────────────
import io
import os
from datetime import timedelta

from django.core.management import call_command
from django.core.management.base import CommandError


class BulkOfflineTicketTests(OfflineTicketBase):
    def setUp(self):
        super().setUp()
        self.event.slug = 'taraba-social-media-festival'
        self.event.save(update_fields=['slug'])
        self.dir = tempfile.mkdtemp(prefix='darra-bulk-')
        self.addCleanup(shutil.rmtree, self.dir, ignore_errors=True)

    def csv(self, text, bom=False):
        path = os.path.join(self.dir, 'tickets.csv')
        with open(path, 'w', encoding='utf-8-sig' if bom else 'utf-8', newline='') as fh:
            fh.write(text)
        return path

    def run_cmd(self, path, *args):
        out, err = io.StringIO(), io.StringIO()
        call_command('bulk_offline_tickets', path, '--event', 'taraba-social-media-festival', '--pause', '0',
                     *args, stdout=out, stderr=err)
        return out.getvalue(), err.getvalue()

    def tickets_for(self, email):
        return FastEventTicket.objects.filter(buyer__email__iexact=email).count()

    # --- dry run ---

    def test_dry_run_checks_rows_but_creates_and_sends_nothing(self):
        path = self.csv('name,email\nAmina Bello,amina@example.com\nJohn Musa,john@example.com\n')
        out, _ = self.run_cmd(path, '--tier', 'Regular', '--method', 'transfer')
        self.assertIn('amina@example.com', out)
        self.assertIn('2 to issue (2 ticket(s))', out)
        self.assertIn('Dry run', out)
        self.assertEqual(FastEventTicket.objects.count(), 0)
        self.assertEqual(Payment.objects.count(), 0)
        self.assertEqual(len(mail.outbox), 0)

    # --- sending ---

    def test_send_issues_and_emails_everyone_once(self):
        path = self.csv('name,email,tier,quantity\n'
                        'Amina Bello,amina@example.com,VIP,1\n'
                        'John Musa,john@example.com,regular,2\n')
        out, _ = self.run_cmd(path, '--method', 'transfer', '--send', '--by', self.staff.email)
        self.assertEqual(self.tickets_for('amina@example.com'), 1)
        self.assertEqual(self.tickets_for('john@example.com'), 2)
        self.assertEqual(sorted(m.to[0] for m in mail.outbox), ['amina@example.com', 'john@example.com'])
        john = Payment.objects.get(user__email='john@example.com')
        self.assertEqual(john.payment_provider, Payment.PaymentProvider.OFFLINE)
        self.assertEqual(john.offline_method, 'transfer')
        self.assertEqual(john.amount, Decimal('10000.00'))   # 2 x Regular at list price
        self.assertEqual(john.issued_by, self.staff)
        self.vip.refresh_from_db(); self.regular.refresh_from_db()
        self.assertEqual((self.vip.quantity_sold, self.regular.quantity_sold), (1, 2))
        self.assertIn('2 issued', out)

    def test_running_it_again_skips_people_who_already_have_tickets(self):
        path = self.csv('name,email\nAmina Bello,amina@example.com\n')
        self.run_cmd(path, '--tier', 'VIP', '--method', 'cash', '--send')
        mail.outbox.clear()
        out, _ = self.run_cmd(path, '--tier', 'VIP', '--method', 'cash', '--send')
        self.assertIn('already has tickets', out)
        self.assertEqual(self.tickets_for('amina@example.com'), 1)
        self.assertEqual(len(mail.outbox), 0)

    def test_allow_repeat_issues_a_second_set(self):
        path = self.csv('name,email\nAmina Bello,amina@example.com\n')
        self.run_cmd(path, '--tier', 'VIP', '--method', 'cash', '--send')
        with patch('apps.payments.offline.DUPLICATE_WINDOW', timedelta(seconds=0)):
            self.run_cmd(path, '--tier', 'VIP', '--method', 'cash', '--send', '--allow-repeat')
        self.assertEqual(self.tickets_for('amina@example.com'), 2)

    def test_limit_works_in_batches_across_runs(self):
        path = self.csv('name,email\n' + ''.join(f'P{i},p{i}@example.com\n' for i in range(5)))
        self.run_cmd(path, '--tier', 'Regular', '--method', 'cash', '--send', '--limit', '2')
        self.assertEqual(len(mail.outbox), 2)
        self.run_cmd(path, '--tier', 'Regular', '--method', 'cash', '--send', '--limit', '2')
        self.run_cmd(path, '--tier', 'Regular', '--method', 'cash', '--send', '--limit', '2')
        self.assertEqual(len(mail.outbox), 5)
        self.assertEqual(FastEventTicket.objects.count(), 5)

    def test_complimentary_is_free_and_needs_a_note(self):
        path = self.csv('name,email\nGuest One,g1@example.com\n')
        out, _ = self.run_cmd(path, '--tier', 'VIP', '--method', 'free', '--send')
        self.assertIn('need a note', out)
        self.assertEqual(FastEventTicket.objects.count(), 0)
        self.run_cmd(path, '--tier', 'VIP', '--method', 'free', '--note', 'Invited speaker', '--send')
        p = Payment.objects.get(user__email='g1@example.com')
        self.assertEqual((p.offline_method, p.amount, p.offline_note), ('complimentary', Decimal('0.00'), 'Invited speaker'))

    def test_amount_column_accepts_naira_formatting(self):
        path = self.csv('name,email,amount\nAmina Bello,amina@example.com,"₦15,000"\n')
        self.run_cmd(path, '--tier', 'VIP', '--method', 'transfer', '--send')
        self.assertEqual(Payment.objects.get(user__email='amina@example.com').amount, Decimal('15000.00'))

    # --- problem rows are reported and left out; the rest still go ---

    def test_bad_rows_are_left_out_and_good_rows_still_go(self):
        path = self.csv('name,email,tier,quantity\n'
                        'Good One,good@example.com,VIP,1\n'
                        'Bad Email,not-an-email,VIP,1\n'
                        ',noname@example.com,VIP,1\n'
                        'Wrong Tier,wt@example.com,Platinum,1\n'
                        'Zero,zero@example.com,VIP,0\n'
                        'Good Twice,GOOD@example.com,Regular,1\n')
        out, _ = self.run_cmd(path, '--method', 'cash', '--send')
        self.assertIn('is not a valid email', out)
        self.assertIn('name is empty', out)
        self.assertIn('no ticket type called "Platinum" (this event has: Regular, VIP)', out)
        self.assertIn('quantity must be a whole number', out)
        self.assertIn('listed twice', out)
        self.assertEqual(sorted(m.to[0] for m in mail.outbox), ['good@example.com'])
        self.assertEqual(FastEventTicket.objects.count(), 1)

    def test_running_out_of_seats_fails_that_row_only(self):
        path = self.csv('name,email,quantity\nA,a@example.com,4\nB,b@example.com,4\nC,c@example.com,1\n')
        out, err = self.run_cmd(path, '--tier', 'VIP', '--method', 'cash', '--send')   # VIP has 5 seats
        self.assertIn('only 5 left, so some rows will fail', out)
        self.assertIn('NOT issued', err)
        self.assertEqual(self.tickets_for('a@example.com'), 4)
        self.assertEqual(self.tickets_for('b@example.com'), 0)
        self.assertEqual(self.tickets_for('c@example.com'), 1)

    def test_a_failed_email_keeps_the_tickets_and_is_reported(self):
        path = self.csv('name,email\nBad Box,bad@example.com\nAmina Bello,amina@example.com\n')
        with override_settings(EMAIL_BACKEND='apps.payments.tests.FailForBadAddress'):
            out, err = self.run_cmd(path, '--tier', 'Regular', '--method', 'cash', '--send')
        self.assertIn('email FAILED', err)
        self.assertEqual(self.tickets_for('bad@example.com'), 1)
        self.assertEqual([m.to[0] for m in mail.outbox], ['amina@example.com'])
        self.assertIn('Resend ticket email', out)

    def test_it_stops_after_three_email_failures_in_a_row(self):
        path = self.csv('name,email\n' + ''.join(f'P{i},p{i}@example.com\n' for i in range(6)))
        failing = offline.EmailOutcome(sent=[], failed=['x@example.com'])
        with patch('apps.payments.management.commands.bulk_offline_tickets.email_offline_tickets', return_value=failing):
            _, err = self.run_cmd(path, '--tier', 'Regular', '--method', 'cash', '--send')
        self.assertIn('Stopping: 3 emails failed in a row', err)
        self.assertEqual(Payment.objects.count(), 3)

    def test_results_file_is_written(self):
        path = self.csv('name,email\nAmina Bello,amina@example.com\n')
        out, _ = self.run_cmd(path, '--tier', 'VIP', '--method', 'cash', '--send')
        reports = [f for f in os.listdir(self.dir) if f.startswith('tickets-results-')]
        self.assertEqual(len(reports), 1)
        with open(os.path.join(self.dir, reports[0]), encoding='utf-8') as fh:
            body = fh.read()
        self.assertIn('amina@example.com', body)
        self.assertIn('issued and emailed', body)

    # --- file and option handling ---

    def test_excel_style_file_with_bom_and_odd_headers_works(self):
        path = self.csv(' Name , EMAIL \nAmina Bello, amina@example.com \n\n', bom=True)
        self.run_cmd(path, '--tier', 'vip', '--method', 'Bank Transfer', '--send')
        self.assertEqual(self.tickets_for('amina@example.com'), 1)
        self.assertEqual(Payment.objects.get().offline_method, 'transfer')

    def test_refuses_bad_setup(self):
        good = self.csv('name,email\nA,a@example.com\n')
        with self.assertRaisesMessage(CommandError, 'No event "nope"'):
            call_command('bulk_offline_tickets', good, '--event', 'nope', stdout=io.StringIO())
        with self.assertRaisesMessage(CommandError, 'The first row must be headers'):
            self.run_cmd(self.csv('Amina,amina@example.com\n'))
        with self.assertRaisesMessage(CommandError, '--tier'):
            self.run_cmd(good, '--tier', 'Platinum')
        with self.assertRaisesMessage(CommandError, '--method must be'):
            self.run_cmd(good, '--method', 'crypto')
        with self.assertRaisesMessage(CommandError, 'No staff account'):
            self.run_cmd(good, '--by', 'nobody@example.com')
        self.assertEqual(Payment.objects.count(), 0)

    def test_ambiguous_tier_word_must_be_written_in_full(self):
        TicketTier.objects.create(name='VIP Table', color='#000', price=Decimal('50000'), quantity_available=2)
        self.event.ticket_tiers.add(TicketTier.objects.get(name='VIP Table'))
        path = self.csv('name,email,tier\nA,a@example.com,table vip\nB,b@example.com,VIP\nC,c@example.com,vip table\n')
        out, _ = self.run_cmd(path, '--method', 'cash')
        self.assertIn('no ticket type called "table vip"', out)
        self.assertIn('row 3    b@example.com', out)
        self.assertIn('1 x VIP ', out)          # exact name wins over the word match
        self.assertIn('1 x VIP Table', out)

    def test_invisible_characters_from_copy_paste_are_removed(self):
        path = self.csv('name,email\n\u2060Buma  Napiya Paninga\u200b,\u200bnapiya@example.com\n')
        self.run_cmd(path, '--tier', 'Regular', '--method', 'transfer', '--send')
        p = Payment.objects.get()
        self.assertEqual(p.user.email, 'napiya@example.com')
        self.assertEqual(p.user.full_name, 'Buma Napiya Paninga')


# ──────────────────────────────────────────────────────────────────────────
# Seller dashboard: attendance for an event (online + offline tickets)
# ──────────────────────────────────────────────────────────────────────────
from rest_framework.test import APIClient


class EventAttendanceTests(OfflineTicketBase):
    URL = '/api/events/attendance/'

    def setUp(self):
        super().setUp()
        self.api = APIClient(); self.api.force_authenticate(self.seller)

    def online_ticket(self, buyer, tier=None, **kw):
        """A ticket the way an online purchase leaves it: a successful gateway payment, not an offline one."""
        tier = tier or self.regular
        pay = Payment.objects.create(user=buyer, reference=f'PAYSTACK-{buyer.pk}', amount=tier.price,
                                     status=Payment.PaymentStatus.SUCCESS, payment_provider='paystack')
        purchase = Purchase.objects.create(payment=pay, product=self.event, quantity=1, unit_price=tier.price,
                                           total_price=tier.price, selected_ticket_tier=tier)
        return FastEventTicket.objects.create(purchase=purchase, buyer=buyer, event=self.event, **kw)

    def test_lists_online_and_offline_tickets_with_names_and_emails(self):
        self.issue(buyer_name='Amina Bello', buyer_email='amina@example.com')
        self.online_ticket(make_user(email='ngozi@example.com', full_name='Ngozi Eze'))
        data = self.api.get(self.URL).json()
        self.assertEqual(data['event']['id'], self.event.id)
        got = {a['email']: a for a in data['attendees']}
        self.assertEqual(set(got), {'amina@example.com', 'ngozi@example.com'})
        self.assertEqual((got['amina@example.com']['name'], got['amina@example.com']['source']), ('Amina Bello', 'offline'))
        self.assertEqual((got['ngozi@example.com']['name'], got['ngozi@example.com']['source']), ('Ngozi Eze', 'online'))
        self.assertEqual(got['amina@example.com']['tier'], 'VIP')
        self.assertFalse(got['amina@example.com']['attended'])
        s = data['summary']
        self.assertEqual((s['total'], s['attended'], s['not_yet'], s['online'], s['offline']), (2, 0, 2, 1, 1))

    def test_scanning_a_ticket_at_the_gate_shows_as_attended(self):
        r = self.issue(buyer_email='amina@example.com')
        res = self.api.post(f'/api/events/verify/{r.tickets[0].ticket_id}/')
        self.assertEqual(res.status_code, 200)
        data = self.api.get(self.URL).json()
        a = data['attendees'][0]
        self.assertTrue(a['attended'])
        self.assertIsNotNone(a['scanned_at'])
        self.assertEqual((data['summary']['attended'], data['summary']['not_yet']), (1, 0))

    def test_voided_tickets_are_left_out(self):
        r = self.issue(buyer_email='amina@example.com')
        self.issue(buyer_name='John', buyer_email='john@example.com')
        offline.void_offline_payment(r.payment)
        data = self.api.get(self.URL).json()
        self.assertEqual([a['email'] for a in data['attendees']], ['john@example.com'])

    def test_a_buyer_with_two_tickets_appears_twice_and_tiers_are_counted(self):
        self.issue(quantity=2, buyer_email='amina@example.com', tier=self.regular)
        self.issue(buyer_name='John', buyer_email='john@example.com', tier=self.vip)
        s = self.api.get(self.URL).json()['summary']
        self.assertEqual(s['total'], 3)
        self.assertEqual({t['name']: t['total'] for t in s['by_tier']}, {'Regular': 2, 'VIP': 1})

    def test_each_seller_sees_only_their_own_events(self):
        self.issue(buyer_email='amina@example.com')
        other = APIClient(); other.force_authenticate(make_seller())
        data = other.get(self.URL).json()
        self.assertEqual((data['events'], data['attendees'], data['summary']), ([], [], None))
        self.assertEqual(other.get(self.URL, {'event': self.event.id}).status_code, 404)

    def test_choosing_an_event_and_unknown_ids(self):
        self.issue(buyer_email='amina@example.com')
        second = make_event(owner=self.seller, title='Other Fest', tiers=[('Gate', 1000, 5)])
        self.issue(product=second, tier=second.ticket_tiers.get(), buyer_name='John', buyer_email='john@example.com')
        self.assertEqual(len(self.api.get(self.URL, {'event': self.event.id}).json()['attendees']), 1)
        res = self.api.get(self.URL, {'event': second.id}).json()
        self.assertEqual([a['email'] for a in res['attendees']], ['john@example.com'])
        self.assertEqual({e['id'] for e in res['events']}, {self.event.id, second.id})
        self.assertEqual(self.api.get(self.URL, {'event': 999999}).status_code, 404)
        self.assertEqual(self.api.get(self.URL, {'event': 'abc'}).status_code, 404)

    def test_requires_login_and_empty_for_a_seller_with_no_tickets(self):
        self.assertIn(APIClient().get(self.URL).status_code, (401, 403))
        data = self.api.get(self.URL).json()
        self.assertEqual((data['events'], data['attendees']), ([], []))
