"""Which sellers should get the "add your first product" reminder."""

from datetime import timedelta

from django.contrib.auth import get_user_model
from django.db.models import Exists, OuterRef
from django.utils import timezone

from products.models import Product

User = get_user_model()


def empty_store_sellers(min_age_days=2):
    """
    Sellers whose store is open but has nothing buyers can see, newest sign-ups first.

    A store counts as empty when it has no *published* product (a seller whose
    only products are unpublished is just as empty to a buyer). Left out:
      * stores closed on purpose (store_active is off), unverified or disabled accounts;
      * sellers who joined within `min_age_days`, who are still setting up;
      * sellers already sent this reminder (product_reminder_sent_at is set).
    """
    published = Product.objects.filter(owner=OuterRef('pk'), is_published=True)
    cutoff = timezone.now() - timedelta(days=min_age_days)
    return (
        User.objects
        .filter(
            user_type=User.UserType.SELLER,
            is_active=True,
            is_verified=True,
            store_active=True,
            product_reminder_sent_at__isnull=True,
            created_at__lte=cutoff,
        )
        .exclude(Exists(published))
        .order_by('-created_at', '-pk')
    )
