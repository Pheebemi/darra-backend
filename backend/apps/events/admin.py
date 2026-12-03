from django.contrib import admin, messages
from django.core.exceptions import PermissionDenied
from django.http import HttpResponseRedirect
from django.template.response import TemplateResponse
from django.urls import path, reverse
from django.utils.html import format_html

from apps.payments.forms import IssueOfflineTicketsForm
from apps.payments.models import Payment
from apps.payments.offline import OfflineIssueError, email_offline_tickets, issue_offline_tickets, void_offline_payment
from .models import EventTicket, OfflineTicket
from .fast_models import FastEventTicket

@admin.register(EventTicket)
class EventTicketAdmin(admin.ModelAdmin):
    list_display = [
        'ticket_id', 
        'event', 
        'buyer', 
        'quantity', 
        'is_used', 
        'created_at'
    ]
    list_filter = [
        'is_used', 
        'event', 
        'created_at', 
        'verified_by'
    ]
    search_fields = [
        'ticket_id', 
        'event__title', 
        'buyer__email', 
        'buyer__full_name'
    ]
    readonly_fields = [
        'ticket_id', 
        'created_at', 
        'qr_code',
        'qr_code_display'
    ]
    ordering = ['-created_at']
    
    fieldsets = (
        ('Ticket Information', {
            'fields': ('ticket_id', 'event', 'buyer', 'quantity', 'qr_code')
        }),
        ('Status', {
            'fields': ('is_used', 'used_at', 'verified_by', 'verified_at')
        }),
        ('Purchase Details', {
            'fields': ('purchase', 'created_at')
        }),
    )
    
    def has_add_permission(self, request):
        # Only allow viewing existing tickets, not creating new ones manually
        return False
    
    actions = ['regenerate_qr_codes', 'mark_as_unused']
    
    def regenerate_qr_codes(self, request, queryset):
        """Regenerate QR codes for selected tickets"""
        count = 0
        for ticket in queryset:
            try:
                ticket.generate_qr_code()
                ticket.save()
                count += 1
            except Exception as e:
                self.message_user(request, f"Error regenerating QR for ticket {ticket.ticket_id}: {str(e)}", level='ERROR')
        
        self.message_user(request, f"Successfully regenerated QR codes for {count} tickets.")
    regenerate_qr_codes.short_description = "Regenerate QR codes for selected tickets"
    
    def mark_as_unused(self, request, queryset):
        """Mark selected tickets as unused (for testing)"""
        count = queryset.update(is_used=False, used_at=None, verified_by=None, verified_at=None)
        self.message_user(request, f"Marked {count} tickets as unused.")
    mark_as_unused.short_description = "Mark tickets as unused (for testing)"
    
    def qr_code_display(self, obj):
        """Display QR code image in admin"""
        if obj.qr_code:
            return f'<img src="{obj.qr_code.url}" width="100" height="100" />'
        return "No QR code generated"
    qr_code_display.allow_tags = True
    qr_code_display.short_description = "QR Code Preview"

@admin.register(FastEventTicket)
class FastEventTicketAdmin(admin.ModelAdmin):
    list_display = [
        'ticket_id', 
        'event', 
        'buyer', 
        'quantity', 
        'is_used', 
        'created_at'
    ]
    list_filter = [
        'is_used', 
        'event', 
        'created_at', 
        'verified_by'
    ]
    search_fields = [
        'ticket_id', 
        'event__title', 
        'buyer__email', 
        'buyer__full_name'
    ]
    readonly_fields = [
        'ticket_id', 
        'created_at', 
        'ticket_png',
        'ticket_png_display'
    ]
    ordering = ['-created_at']
    
    fieldsets = (
        ('Ticket Information', {
            'fields': ('ticket_id', 'event', 'buyer', 'quantity', 'ticket_png')
        }),
        ('Status', {
            'fields': ('is_used', 'used_at', 'verified_by', 'verified_at')
        }),
        ('Purchase Details', {
            'fields': ('purchase', 'created_at')
        }),
    )
    
    def has_add_permission(self, request):
        # Only allow viewing existing tickets, not creating new ones manually
        return False
    
    actions = ['mark_as_unused']
    
    def mark_as_unused(self, request, queryset):
        """Mark selected tickets as unused (for testing)"""
        count = queryset.update(is_used=False, used_at=None, verified_by=None, verified_at=None)
        self.message_user(request, f"Marked {count} fast tickets as unused.")
    mark_as_unused.short_description = "Mark fast tickets as unused (for testing)"
    
    def ticket_png_display(self, obj):
        """Display PNG ticket image in admin"""
        if obj.ticket_png:
            return f'<img src="{obj.ticket_png.url}" width="200" height="150" />'
        return "No PNG ticket generated"
    ticket_png_display.allow_tags = True
    ticket_png_display.short_description = "PNG Ticket Preview"


@admin.register(OfflineTicket)
class OfflineTicketAdmin(admin.ModelAdmin):
    """
    The "Offline tickets" tab: tickets staff issue by hand for people who paid
    outside Darra (cash, transfer, POS) or got one free. The list shows only
    those; the "Issue offline tickets" button opens a one-page form.
    """
    change_list_template = 'admin/events/offlineticket/change_list.html'
    list_display = ['reference', 'buyer', 'event_name', 'ticket_type', 'ticket_count', 'amount_paid',
                    'offline_method', 'status', 'issued_by', 'created_at']
    list_filter = ['status', 'offline_method', 'created_at']
    search_fields = ['reference', 'user__email', 'user__full_name', 'offline_note', 'purchases__product__title']
    list_select_related = ['user', 'issued_by']
    ordering = ['-created_at']
    actions = ['resend_ticket_email', 'void_tickets']
    fields = ['reference', 'status', 'buyer', 'offline_copies', 'event_name', 'ticket_type', 'ticket_count',
              'amount_paid', 'offline_method', 'offline_note', 'issued_by', 'created_at']
    readonly_fields = fields

    # Tickets are issued through the form and cancelled through "Void", never
    # edited or deleted by hand: that keeps the seat count and the audit trail honest.
    def has_add_permission(self, request):
        return False

    def has_change_permission(self, request, obj=None):
        return False

    def has_delete_permission(self, request, obj=None):
        return False

    def can_issue(self, request):
        user = request.user
        return user.is_active and user.is_staff and (user.is_superuser or user.has_perm('events.issue_offlineticket'))

    def get_queryset(self, request):
        return (super().get_queryset(request)
                .filter(payment_provider=Payment.PaymentProvider.OFFLINE)
                .prefetch_related('purchases__product', 'purchases__selected_ticket_tier'))

    def changelist_view(self, request, extra_context=None):
        extra_context = {**(extra_context or {}), 'can_issue': self.can_issue(request)}
        return super().changelist_view(request, extra_context)

    # ── list columns ───────────────────────────────────────────────────────
    @admin.display(description='Buyer')
    def buyer(self, obj):
        return f"{obj.user.full_name} <{obj.user.email}>" if obj.user.full_name else obj.user.email

    def _purchase(self, obj):
        purchases = list(obj.purchases.all())
        return purchases[0] if purchases else None

    @admin.display(description='Event')
    def event_name(self, obj):
        p = self._purchase(obj)
        return p.product.title if p else '—'

    @admin.display(description='Ticket types')
    def ticket_type(self, obj):
        parts = [f"{p.quantity} × {p.selected_ticket_tier.display_name}" for p in obj.purchases.all() if p.selected_ticket_tier]
        return ', '.join(parts) or '—'

    @admin.display(description='Tickets')
    def ticket_count(self, obj):
        return sum(p.quantity for p in obj.purchases.all())

    @admin.display(description='Amount paid')
    def amount_paid(self, obj):
        return 'Free' if obj.amount == 0 else f"₦{obj.amount:,.2f}"

    # ── the issue form ─────────────────────────────────────────────────────
    def get_urls(self):
        custom = [path('issue/', self.admin_site.admin_view(self.issue_view), name='events_offlineticket_issue')]
        return custom + super().get_urls()

    def issue_view(self, request):
        """One simple form: pick the event, enter how many of each ticket type, enter the buyer."""
        if not self.can_issue(request):
            raise PermissionDenied
        raw = request.POST.get('event') if request.method == 'POST' else request.GET.get('event')
        event_id = int(raw) if raw and raw.isdigit() else None
        form = IssueOfflineTicketsForm(request.POST or None, event_id=event_id)

        if request.method == 'POST' and form.is_valid():
            try:
                result = issue_offline_tickets(
                    product=form.event, lines=form.lines(),
                    buyer_name=form.cleaned_data['buyer_name'], buyer_email=form.cleaned_data['buyer_email'],
                    method=form.cleaned_data['method'], amount=form.cleaned_data['amount_paid'],
                    note=form.cleaned_data['note'], issued_by=request.user, copy_emails=form.copy_emails,
                )
            except OfflineIssueError as exc:
                form.add_error(None, str(exc))
            else:
                self._report_issue(request, result, send_email=form.cleaned_data['send_email'])
                # Back to the form for the next buyer, with the same event selected.
                return HttpResponseRedirect(f"{reverse('admin:events_offlineticket_issue')}?event={form.event.pk}")

        context = {**self.admin_site.each_context(request), 'title': 'Issue offline tickets',
                   'form': form, 'opts': self.model._meta}
        return TemplateResponse(request, 'admin/events/offlineticket/issue_offline.html', context)

    def _report_issue(self, request, result, send_email):
        payment, n = result.payment, len(result.tickets)
        link = format_html('<a href="{}">{}</a>', reverse('admin:events_offlineticket_change', args=[payment.pk]), payment.reference)
        what = f"{n} ticket{'s' if n != 1 else ''} ({result.summary}) for {result.product.title}"
        if not send_email:
            messages.success(request, format_html("Issued {} to {} (not emailed). Reference {}.", what, result.user.email, link))
            return
        outcome = email_offline_tickets(payment)
        if outcome:
            messages.success(request, format_html("Issued {} and emailed them to {}. Reference {}.", what, ', '.join(outcome.sent), link))
        else:
            sent = f" It did reach {', '.join(outcome.sent)}." if outcome.sent else ""
            messages.warning(request, format_html(
                "Issued {} to {}, but the email did NOT send to {}.{} The tickets are saved: tick {} in the list and run "
                "\"Resend ticket email\" to try again.", what, result.user.email, ', '.join(outcome.failed), sent, link))

    # ── actions ────────────────────────────────────────────────────────────
    @admin.action(description="Resend ticket email")
    def resend_ticket_email(self, request, queryset):
        if not self.can_issue(request):
            raise PermissionDenied
        sales = skipped = 0
        failed = []
        for payment in queryset:
            if payment.status != Payment.PaymentStatus.SUCCESS:
                skipped += 1
                continue
            outcome = email_offline_tickets(payment)
            sales += 1 if outcome.sent else 0
            failed += outcome.failed
        if sales:
            messages.success(request, f"Emailed the tickets for {sales} sale(s).")
        if failed:
            messages.error(request, f"The email failed for: {', '.join(failed)}. Try again in a minute.")
        if skipped:
            messages.warning(request, f"{skipped} selected sale(s) were skipped: voided tickets can't be emailed.")

    @admin.action(description="Void tickets (stops them working, frees the seats)")
    def void_tickets(self, request, queryset):
        if not self.can_issue(request):
            raise PermissionDenied
        sales = voided = skipped = 0
        for payment in queryset:
            count = void_offline_payment(payment)
            if count:
                sales += 1
                voided += count
            else:
                skipped += 1
        if sales:
            messages.success(request, f"Voided {voided} ticket(s) across {sales} sale(s). They no longer scan, and the seats are back on sale.")
        if skipped:
            messages.warning(request, f"{skipped} selected sale(s) were skipped: they were already voided.")
