from decimal import Decimal

from django import forms

from products.models import Product
from .models import Payment
from .offline import MAX_TICKETS_PER_ISSUE


def ticket_choices(only_product_id=None):
    """
    One dropdown holding every sellable ticket type, grouped by event:
    "Taraba Social Media Festival" -> "VIP · ₦20,000 · 45 left". A single
    dropdown (no JavaScript) keeps the page simple. Values are "<event>:<tier>".
    """
    events = Product.objects.filter(product_type=Product.ProductType.EVENT).order_by('-created_at')
    if only_product_id:
        events = events.filter(pk=only_product_id)
    groups = []
    for event in events.prefetch_related('ticket_tiers'):
        options = []
        for tier in event.ticket_tiers.all():
            if not tier.is_active or tier.remaining_quantity <= 0:
                continue
            options.append((f"{event.pk}:{tier.pk}",
                            f"{tier.display_name} · ₦{tier.price:,.0f} · {tier.remaining_quantity} left"))
        if options:
            groups.append((event.title, options))
    return groups


class IssueOfflineTicketsForm(forms.Form):
    ticket = forms.ChoiceField(label="Event and ticket type")
    quantity = forms.IntegerField(label="How many tickets", min_value=1, max_value=MAX_TICKETS_PER_ISSUE, initial=1)
    buyer_name = forms.CharField(label="Buyer's name", max_length=255)
    buyer_email = forms.EmailField(
        label="Buyer's email",
        help_text="The tickets are emailed here. If this person has no email, use the organiser's.",
    )
    method = forms.ChoiceField(label="How was it paid?", choices=Payment.OfflineMethod.choices, initial='transfer')
    amount_paid = forms.DecimalField(
        label="Amount paid (₦)", required=False, min_value=Decimal('0'), max_digits=10, decimal_places=2,
        help_text="Leave empty to use the ticket price × quantity. Ignored for complimentary tickets.",
    )
    note = forms.CharField(
        label="Reference / note", required=False, max_length=255,
        help_text="Bank transfer reference, who collected the cash — or, for free tickets, why (required).",
    )
    send_email = forms.BooleanField(label="Email the tickets to the buyer now", required=False, initial=True)

    def __init__(self, *args, only_product_id=None, **kwargs):
        super().__init__(*args, **kwargs)
        self.fields['ticket'].choices = [('', '— choose —')] + ticket_choices(only_product_id)

    def clean(self):
        data = super().clean()
        if data.get('method') == Payment.OfflineMethod.COMPLIMENTARY and not (data.get('note') or '').strip():
            self.add_error('note', "Say why these tickets are free (e.g. \"Influencer guest\").")
        return data

    def selected(self):
        """The (Product, TicketTier) chosen in the dropdown."""
        from products.models import TicketTier
        product_id, tier_id = self.cleaned_data['ticket'].split(':')
        return Product.objects.get(pk=product_id), TicketTier.objects.get(pk=tier_id)
