"""
Tests for registration validation, the password reset flow, and that the
authentication rate limit actually fires (it was a silent no-op before).
"""

import json
from datetime import timedelta
from io import StringIO
from unittest import mock

from django.contrib.auth import get_user_model
from django.contrib.auth.tokens import default_token_generator
from django.core import mail
from django.core.cache import cache
from django.core.management import call_command
from django.core.management.base import CommandError
from django.test import TestCase
from django.utils import timezone
from django.utils.http import urlsafe_base64_encode
from django.utils.encoding import force_bytes
from rest_framework.test import APIClient

from core.test_factories import make_product, make_seller, make_user

User = get_user_model()


class RegistrationValidationTests(TestCase):
    def setUp(self):
        cache.clear()

    def _register(self, **over):
        body = {
            'email': 'new@example.com',
            'password': 'Str0ng-Pass-42!',
            'full_name': 'New User',
            'user_type': 'buyer',
        }
        body.update(over)
        return self.client.post('/api/auth/register/', data=json.dumps(body),
                                content_type='application/json')

    def test_valid_registration_succeeds(self):
        res = self._register()
        self.assertEqual(res.status_code, 201)

    def test_common_password_is_rejected(self):
        res = self._register(password='password')
        self.assertEqual(res.status_code, 400)

    def test_all_numeric_password_is_rejected(self):
        res = self._register(password='12345678')
        self.assertEqual(res.status_code, 400)

    def test_duplicate_email_is_rejected(self):
        make_user(email='taken@example.com')
        res = self._register(email='taken@example.com')
        self.assertEqual(res.status_code, 400)


class PasswordResetTests(TestCase):
    def setUp(self):
        cache.clear()
        self.user = make_user(email='reset@example.com', is_verified=False)
        self.user.set_password('OldPass-123!')
        self.user.save()

    def _request(self, email):
        return self.client.post('/api/auth/password-reset/',
                                data=json.dumps({'email': email}),
                                content_type='application/json')

    def _link_parts(self):
        token = default_token_generator.make_token(self.user)
        uid = urlsafe_base64_encode(force_bytes(self.user.pk))
        return uid, token

    def test_request_does_not_reveal_whether_account_exists(self):
        known = self._request('reset@example.com').json()['message']
        unknown = self._request('nobody@example.com').json()['message']
        self.assertEqual(known, unknown)

    def test_get_validates_a_good_link(self):
        uid, token = self._link_parts()
        res = self.client.get(f'/api/auth/password-reset/{uid}/{token}/')
        self.assertEqual(res.status_code, 200)
        self.assertTrue(res.json()['valid'])

    def test_get_rejects_a_bad_token(self):
        uid, _ = self._link_parts()
        res = self.client.get(f'/api/auth/password-reset/{uid}/not-a-token/')
        self.assertEqual(res.status_code, 400)
        self.assertFalse(res.json()['valid'])

    def test_reset_sets_password_and_verifies_account(self):
        uid, token = self._link_parts()
        res = self.client.post(
            f'/api/auth/password-reset/{uid}/{token}/',
            data=json.dumps({'password': 'BrandNew-Pass-9!'}),
            content_type='application/json',
        )
        self.assertEqual(res.status_code, 200)
        self.user.refresh_from_db()
        self.assertTrue(self.user.check_password('BrandNew-Pass-9!'))
        self.assertFalse(self.user.check_password('OldPass-123!'))
        # An unverified user who proved control of their email is now verified.
        self.assertTrue(self.user.is_verified)

    def test_token_is_single_use(self):
        uid, token = self._link_parts()
        url = f'/api/auth/password-reset/{uid}/{token}/'
        self.client.post(url, data=json.dumps({'password': 'FirstReset-1!'}),
                         content_type='application/json')
        second = self.client.post(url, data=json.dumps({'password': 'SecondReset-2!'}),
                                  content_type='application/json')
        self.assertEqual(second.status_code, 400)
        self.user.refresh_from_db()
        self.assertTrue(self.user.check_password('FirstReset-1!'))

    def test_weak_password_is_rejected_on_reset(self):
        uid, token = self._link_parts()
        res = self.client.post(f'/api/auth/password-reset/{uid}/{token}/',
                               data=json.dumps({'password': 'password'}),
                               content_type='application/json')
        self.assertEqual(res.status_code, 400)


class AuthThrottleTests(TestCase):
    """The scoped throttles used to be a no-op. Prove login now blocks."""

    def setUp(self):
        cache.clear()

    def test_login_is_rate_limited_after_repeated_attempts(self):
        make_user(email='target@example.com')
        codes = []
        # Limit is 10/minute per IP.
        for i in range(13):
            res = self.client.post(
                '/api/auth/login/',
                data=json.dumps({'email': 'target@example.com', 'password': f'wrong{i}'}),
                content_type='application/json',
            )
            codes.append(res.status_code)
        self.assertIn(429, codes, "login endpoint never throttled")
        self.assertEqual(codes.index(429), 10)  # first ten allowed, then blocked


class StoreRatingTests(TestCase):
    """
    Shop ratings are derived from the reviews on a seller's products, not
    collected separately — and a public storefront must not expose drafts.
    """

    def setUp(self):
        from rest_framework.test import APIClient
        from core.test_factories import make_seller
        self.client_api = APIClient()
        self.seller = make_seller(brand_name='Rated Store', brand_slug='rated-store')

    def _reviewed_product(self, ratings, owner=None, **kwargs):
        from core.test_factories import make_product, make_payment, make_user
        from apps.payments.models import Payment
        from products.models import Review
        product = make_product(owner=owner or self.seller, **kwargs)
        for rating in ratings:
            buyer = make_user()
            make_payment(user=buyer, product=product, status=Payment.PaymentStatus.SUCCESS)
            Review.objects.create(product=product, user=buyer, rating=rating)
        return product

    def test_store_detail_derives_rating_from_product_reviews(self):
        self._reviewed_product([5, 4])
        self._reviewed_product([3])

        res = self.client_api.get('/api/auth/store/rated-store/')
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res.data['average_rating'], 4.0)
        self.assertEqual(res.data['review_count'], 3)

    def test_unrated_store_reports_none_not_zero(self):
        from core.test_factories import make_product
        make_product(owner=self.seller)
        res = self.client_api.get('/api/auth/store/rated-store/')
        self.assertIsNone(res.data['average_rating'])
        self.assertEqual(res.data['review_count'], 0)

    def test_store_page_hides_unpublished_products(self):
        from core.test_factories import make_product
        make_product(owner=self.seller, title='Live One', is_published=True)
        make_product(owner=self.seller, title='Secret Draft', is_published=False)

        res = self.client_api.get('/api/auth/store/rated-store/')
        titles = [p['title'] for p in res.data['products']]
        self.assertIn('Live One', titles)
        self.assertNotIn('Secret Draft', titles, 'a draft leaked onto the public storefront')

    def test_stores_list_includes_rating(self):
        self._reviewed_product([5, 4])
        res = self.client_api.get('/api/auth/stores/')
        row = next(s for s in res.data['results'] if s['brand_slug'] == 'rated-store')
        self.assertEqual(row['average_rating'], 4.5)
        self.assertEqual(row['review_count'], 2)

    def test_stores_list_product_count_is_not_inflated_by_reviews(self):
        # Joining through reviews fans each product into one row per review.
        # Without distinct=True a 1-product store with 3 reviews would report
        # 3 products.
        self._reviewed_product([5, 4, 3])

        res = self.client_api.get('/api/auth/stores/')
        row = next(s for s in res.data['results'] if s['brand_slug'] == 'rated-store')
        self.assertEqual(row['product_count'], 1)
        self.assertEqual(row['review_count'], 3)

    def test_stores_list_product_count_excludes_drafts(self):
        from core.test_factories import make_product
        make_product(owner=self.seller, is_published=True)
        make_product(owner=self.seller, is_published=False)

        res = self.client_api.get('/api/auth/stores/')
        row = next(s for s in res.data['results'] if s['brand_slug'] == 'rated-store')
        self.assertEqual(row['product_count'], 1, 'drafts were counted on the public listing')

    def test_another_sellers_reviews_do_not_affect_this_store(self):
        from core.test_factories import make_seller
        other = make_seller(brand_name='Other Store', brand_slug='other-store')
        self._reviewed_product([5])
        self._reviewed_product([1], owner=other)

        res = self.client_api.get('/api/auth/store/rated-store/')
        self.assertEqual(res.data['average_rating'], 5.0)
        self.assertEqual(res.data['review_count'], 1)


class OfflineBuyerClaimTests(TestCase):
    """
    Staff issue tickets to an email that has no account yet; a placeholder
    account is created. Signing up with that email must claim it — not be
    refused with "already exists" — so the tickets end up in their library.
    """

    def setUp(self):
        cache.clear()
        self.client = APIClient()
        self.placeholder = User.objects.create_user(
            email='amina@example.com', password=None, full_name='Amina Bello', user_type='buyer')

    def register(self, **kw):
        body = {'email': 'amina@example.com', 'password': 'Str0ng-Pass-42!', 'full_name': 'Amina Bello',
                'user_type': 'buyer'}
        body.update(kw)
        return self.client.post('/api/auth/register/', body, format='json')

    def test_signing_up_claims_the_placeholder_and_keeps_its_tickets(self):
        res = self.register()
        self.assertEqual(res.status_code, 201, res.content)
        self.assertEqual(User.objects.filter(email__iexact='amina@example.com').count(), 1)
        user = User.objects.get(email='amina@example.com')
        self.assertEqual(user.pk, self.placeholder.pk)          # same account, so same library
        self.assertTrue(user.has_usable_password())
        self.assertFalse(user.is_verified)                       # still must verify the email
        self.assertTrue(user.otp)

    def test_the_claim_matches_the_email_ignoring_case(self):
        res = self.register(email='Amina@Example.com')
        self.assertEqual(res.status_code, 201, res.content)
        self.assertEqual(User.objects.count(), 1)

    def test_a_second_signup_after_claiming_is_refused_as_usual(self):
        self.assertEqual(self.register().status_code, 201)
        again = self.register(full_name='Someone Else')
        self.assertEqual(again.status_code, 400)

    def test_a_real_account_is_never_claimable(self):
        User.objects.create_user(email='real@example.com', password='Str0ng-Pass-42!',
                                 full_name='Real', is_verified=True)
        res = self.register(email='real@example.com')
        self.assertEqual(res.status_code, 400)
        # Nor is an ordinary signup that simply has not verified yet.
        User.objects.create_user(email='pending@example.com', password='Str0ng-Pass-42!', full_name='Pending')
        res = self.register(email='pending@example.com')
        self.assertEqual(res.status_code, 400)


class EmptyStoreReminderTests(TestCase):
    """The one-off "add your first product" reminder and its preview."""

    def seller(self, days_old=10, **kw):
        s = make_seller(**kw)
        User.objects.filter(pk=s.pk).update(created_at=timezone.now() - timedelta(days=days_old))
        return s

    def run_cmd(self, *args):
        out, err = StringIO(), StringIO()
        call_command('remind_empty_stores', *args, '--pause', '0', stdout=out, stderr=err)
        return out.getvalue(), err.getvalue()

    def eligible(self, **kw):
        from users.reminders import empty_store_sellers
        return set(empty_store_sellers(**kw).values_list('pk', flat=True))

    # --- who counts as an empty store ---

    def test_a_verified_seller_with_no_products_is_eligible(self):
        s = self.seller()
        self.assertIn(s.pk, self.eligible())

    def test_who_is_left_out(self):
        buyer = make_user()
        unverified = self.seller(is_verified=False)
        closed = self.seller(store_active=False)
        disabled = self.seller(is_active=False)
        brand_new = self.seller(days_old=0)
        reminded = self.seller()
        User.objects.filter(pk=reminded.pk).update(product_reminder_sent_at=timezone.now())
        with_product = self.seller()
        make_product(owner=with_product, is_published=True)
        leave_out = {buyer, unverified, closed, disabled, brand_new, reminded, with_product}
        got = self.eligible()
        for u in leave_out:
            self.assertNotIn(u.pk, got, u.email)

    def test_a_seller_whose_only_product_is_unpublished_still_counts_as_empty(self):
        s = self.seller()
        make_product(owner=s, is_published=False)
        self.assertIn(s.pk, self.eligible())

    def test_min_age_is_adjustable(self):
        s = self.seller(days_old=1)
        self.assertNotIn(s.pk, self.eligible(min_age_days=2))
        self.assertIn(s.pk, self.eligible(min_age_days=0))

    # --- dry run / send ---

    def test_dry_run_lists_sellers_but_sends_nothing_and_marks_nobody(self):
        s = self.seller(email='tolu@example.com', brand_name="Tolu's Studio")
        out, _ = self.run_cmd()
        self.assertIn('tolu@example.com', out)
        self.assertIn('Dry run', out)
        self.assertEqual(len(mail.outbox), 0)
        s.refresh_from_db()
        self.assertIsNone(s.product_reminder_sent_at)

    def test_send_emails_each_seller_once_and_marks_them(self):
        a, b = self.seller(), self.seller()
        out, _ = self.run_cmd('--send')
        self.assertEqual(sorted(m.to[0] for m in mail.outbox), sorted([a.email, b.email]))
        a.refresh_from_db(); b.refresh_from_db()
        self.assertIsNotNone(a.product_reminder_sent_at)
        self.assertIsNotNone(b.product_reminder_sent_at)
        mail.outbox.clear()
        self.run_cmd('--send')  # running it again must not email them twice
        self.assertEqual(len(mail.outbox), 0)

    def test_limit_sends_in_batches_across_runs(self):
        sellers = [self.seller(days_old=10 + i) for i in range(5)]
        self.run_cmd('--send', '--limit', '2')
        self.assertEqual(len(mail.outbox), 2)
        # newest sign-ups first
        self.assertEqual({m.to[0] for m in mail.outbox}, {sellers[0].email, sellers[1].email})
        self.run_cmd('--send', '--limit', '2')
        self.assertEqual(len(mail.outbox), 4)
        self.run_cmd('--send', '--limit', '2')
        self.assertEqual(len(mail.outbox), 5)
        self.assertEqual(len({m.to[0] for m in mail.outbox}), 5)

    def test_a_failed_send_is_not_marked_and_is_retried_next_run(self):
        s = self.seller()
        with mock.patch('users.management.commands.remind_empty_stores.send_create_product_reminder_email',
                        side_effect=RuntimeError('smtp down')):
            _, err = self.run_cmd('--send')
        self.assertIn('FAILED', err)
        s.refresh_from_db()
        self.assertIsNone(s.product_reminder_sent_at)
        self.run_cmd('--send')
        self.assertEqual(len(mail.outbox), 1)

    def test_it_stops_after_three_failures_in_a_row(self):
        for _ in range(6):
            self.seller()
        with mock.patch('users.management.commands.remind_empty_stores.send_create_product_reminder_email',
                        side_effect=RuntimeError('quota')) as send:
            _, err = self.run_cmd('--send')
        self.assertEqual(send.call_count, 3)
        self.assertIn('Stopping after 3', err)

    def test_a_success_resets_the_failure_streak(self):
        for _ in range(4):
            self.seller()
        outcomes = [RuntimeError('x'), RuntimeError('x'), None, RuntimeError('x')]
        with mock.patch('users.management.commands.remind_empty_stores.send_create_product_reminder_email',
                        side_effect=outcomes) as send:
            self.run_cmd('--send')
        self.assertEqual(send.call_count, 4)

    # --- the preview ---

    def test_test_to_sends_one_preview_and_marks_nobody(self):
        s = self.seller()
        out, _ = self.run_cmd('--test-to', 'lemuel@example.com')
        self.assertEqual(len(mail.outbox), 1)
        self.assertEqual(mail.outbox[0].to, ['lemuel@example.com'])
        self.assertTrue(mail.outbox[0].subject.startswith('[TEST] '))
        s.refresh_from_db()
        self.assertIsNone(s.product_reminder_sent_at)

    def test_preview_uses_the_real_name_and_store_when_the_address_has_an_account(self):
        self.seller(email='tolu@example.com', full_name='Tolu Adeyemi', brand_name="Tolu's Studio", brand_slug='tolus-studio')
        self.run_cmd('--test-to', 'TOLU@example.com')
        body = mail.outbox[0].alternatives[0][0]
        self.assertIn('Hi Tolu,', body)
        self.assertIn('Tolu&#x27;s Studio', body)  # the apostrophe is HTML-escaped
        self.assertIn('/store/tolus-studio', body)

    def test_preview_for_an_unknown_address_uses_sample_details(self):
        self.run_cmd('--test-to', 'nobody@example.com')
        self.assertIn('Ada&#x27;s Studio', mail.outbox[0].alternatives[0][0])

    def test_bad_arguments_are_refused(self):
        with self.assertRaises(CommandError):
            self.run_cmd('--test-to', 'not-an-email')
        with self.assertRaises(CommandError):
            self.run_cmd('--test-to', 'a@example.com', '--send')
        with self.assertRaises(CommandError):
            self.run_cmd('--limit', '0')
        self.assertEqual(len(mail.outbox), 0)

    # --- the email itself ---

    def test_the_email_links_to_add_product_and_has_a_plain_text_version(self):
        from django.conf import settings
        s = self.seller(full_name='Chioma Eze Okafor', brand_name='Chi Crafts', brand_slug='chi-crafts')
        self.run_cmd('--send')
        m = mail.outbox[0]
        self.assertEqual(m.subject, 'Your Darra store is ready for its first product')
        self.assertIn('Hi Chioma,', m.body)
        self.assertIn(f'{settings.FRONTEND_URL}/dashboard/seller/create-event', m.body)
        html = m.alternatives[0][0]
        self.assertIn('Chi Crafts', html)
        self.assertIn(f'{settings.FRONTEND_URL}/store/chi-crafts', html)
        self.assertIn('Add your first product', html)

    def test_a_seller_without_a_name_or_store_still_gets_a_sensible_email(self):
        from users.utils import send_create_product_reminder_email
        send_create_product_reminder_email(to_email='x@example.com', seller_name='', brand_name='', brand_slug='')
        m = mail.outbox[0]
        self.assertIn('Hi there,', m.body)
        self.assertNotIn('Your store link', m.alternatives[0][0])
