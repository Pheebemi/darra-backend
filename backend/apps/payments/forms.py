from decimal import Decimal

from django import forms

from products.models import Product
from .models import Payment
from .offline import MAX_TICKETS_PER_ISSUE


def sellable_events():
    """Events that have at least one ticket type on sale, newest first."""
    events = Product.objects.filter(product_type=Product.ProductType.EVENT).order_by('-created_at')
    return [e for e in events.prefetch_related('ticket_tiers') if sellable_tiers(e)]


def sellable_tiers(event):
    return [t for t in event.ticket_tiers.all() if t.is_active and t.remaining_quantity > 0]


class IssueOfflineTicketsForm(forms.Form):
    """
    Pick the event, then say how many of each ticket type: e.g. 1 VIP and
    2 Regular for one buyer, issued together and emailed together. The quantity
    boxes are added for the chosen event, one per ticket type on sale.
    """
    event = forms.ChoiceField(label="Event")
    buyer_name = forms.CharField(label="Buyer's name", max_length=255)
    buyer_email = forms.EmailField(
        label="Buyer's email",
        help_text="All the tickets are emailed here, in one email. If this person has no email, use the organiser's.",
    )
    method = forms.ChoiceField(label="How was it paid?", choices=Payment.OfflineMethod.choices, initial='transfer')
    amount_paid = forms.DecimalField(
        label="Total amount paid (₦)", required=False, min_value=Decimal('0'), max_digits=10, decimal_places=2,
        help_text="For all the tickets together. Leave empty to use the ticket prices. Ignored for complimentary tickets.",
    )
    note = forms.CharField(
        label="Reference / note", required=False, max_length=255,
        help_text="Bank transfer reference, who collected the cash — or, for free tickets, why (required).",
    )
    send_email = forms.BooleanField(label="Email the tickets to the buyer now", required=False, initial=True)

    # Field order on the page: event, then the ticket quantities, then the rest.
    def __init__(self, *args, event_id=None, **kwargs):
        super().__init__(*args, **kwargs)
        self.events = sellable_events()
        self.fields['event'].choices = [('', '— choose an event —')] + [(str(e.pk), e.title) for e in self.events]
        # With only one event on sale there is nothing to choose.
        if event_id is None and len(self.events) == 1:
            event_id = self.events[0].pk
        self.event = next((e for e in self.events if e.pk == event_id), None)
        if self.event:
            self.initial.setdefault('event', str(self.event.pk))
        self.tier_fields = []
        for tier in (sellable_tiers(self.event) if self.event else []):
            name = f"qty_{tier.pk}"
            self.fields[name] = forms.IntegerField(
                label=tier.display_name, required=False, min_value=0, max_value=MAX_TICKETS_PER_ISSUE,
                initial=0, widget=forms.NumberInput(attrs={'min': 0, 'max': tier.remaining_quantity, 'style': 'width:5em'}),
            )
            self.fields[name].tier = tier
            self.tier_fields.append(self[name])
        # Keep the quantity boxes out of the generic field loop; the template draws them in a table.
        self.order_fields(['event'] + [f.name for f in self.tier_fields]
                          + ['buyer_name', 'buyer_email', 'method', 'amount_paid', 'note', 'send_email'])

    @property
    def event_chosen(self):
        return self.event is not None

    @property
    def other_fields(self):
        names = {f.name for f in self.tier_fields} | {'event'}
        return [self[n] for n in self.fields if n not in names]

    def clean(self):
        data = super().clean()
        if self.event is None:
            raise forms.ValidationError("Choose the event first.")
        if str(data.get('event') or '') != str(self.event.pk):
            raise forms.ValidationError("Choose the event first.")
        if not any((data.get(f.name) or 0) > 0 for f in self.tier_fields):
            raise forms.ValidationError("Enter how many tickets to issue for at least one ticket type.")
        if data.get('method') == Payment.OfflineMethod.COMPLIMENTARY and not (data.get('note') or '').strip():
            self.add_error('note', "Say why these tickets are free (e.g. \"Influencer guest\").")
        return data

    def lines(self):
        """[(TicketTier, quantity)] for every ticket type with a quantity."""
        return [(f.field.tier, self.cleaned_data[f.name]) for f in self.tier_fields if self.cleaned_data.get(f.name)]
