from rest_framework import serializers
from django.contrib.auth import get_user_model
from django.contrib.auth.password_validation import validate_password as django_validate_password
from django.core.exceptions import ValidationError as DjangoValidationError
from django.utils.text import slugify
import re
from .models import BankDetail

User = get_user_model()


def run_password_validators(value, user=None):
    """
    Run Django's configured AUTH_PASSWORD_VALIDATORS (min length, common
    passwords, numeric-only, attribute similarity) and surface any failures
    as a single DRF validation error. This is what actually blocks weak
    passwords like 'password' or '12345678' — a bare length check does not.

    Pass `user` where one is known so UserAttributeSimilarityValidator can
    also reject passwords derived from their email or name.
    """
    try:
        django_validate_password(value, user=user)
    except DjangoValidationError as exc:
        raise serializers.ValidationError(list(exc.messages))
    return value


def is_unclaimed_offline_account(user):
    """
    A placeholder buyer created when staff issued tickets offline: never
    verified and with no usable password. Every normal signup has a usable
    password from the start, so this cannot match a real, self-made account.
    """
    return not user.is_verified and not user.has_usable_password()


class UserRegistrationSerializer(serializers.ModelSerializer):
    password = serializers.CharField(write_only=True, min_length=8)

    class Meta:
        model = User
        fields = ['email', 'password', 'full_name', 'user_type', 'brand_name']
        extra_kwargs = {
            'brand_name': {'required': False},
            # The automatic "email must be unique" check would also refuse the
            # placeholder account made for an offline ticket buyer. validate_email
            # below is the uniqueness check, and it knows about that one case.
            'email': {'validators': []},
        }

    def validate_email(self, value):
        existing = User.objects.filter(email__iexact=value).first()
        if existing and not is_unclaimed_offline_account(existing):
            raise serializers.ValidationError("A user with this email already exists.")
        return value

    def validate_password(self, value):
        return run_password_validators(value)

    def validate_brand_name(self, value):
        if self.initial_data.get('user_type') == 'seller':
            if not value:
                raise serializers.ValidationError("Brand name is required for sellers.")
            
            # Check if brand name contains only valid characters
            if not re.match(r'^[a-zA-Z0-9\s-]+$', value):
                raise serializers.ValidationError(
                    "Brand name can only contain letters, numbers, spaces, and hyphens."
                )
            
            # Check if brand slug is unique
            slug = slugify(value)
            if User.objects.filter(brand_slug=slug).exists():
                raise serializers.ValidationError("This brand name is already taken.")
            
        return value

    def create(self, validated_data):
        user_type = validated_data.get('user_type')
        brand_name = validated_data.get('brand_name', '')
        
        if user_type == 'seller' and brand_name:
            validated_data['brand_slug'] = slugify(brand_name)
        
        # Someone whose tickets were issued offline already has a placeholder
        # account under this email. Signing up claims it, so those tickets are
        # in their library once they verify the email (the OTP goes to that
        # inbox, so only its owner can finish).
        claimed = User.objects.filter(email__iexact=validated_data['email']).first()
        if claimed and is_unclaimed_offline_account(claimed):
            claimed.full_name = validated_data['full_name']
            claimed.user_type = validated_data['user_type']
            claimed.brand_name = brand_name
            claimed.set_password(validated_data['password'])
            claimed.save()
            return claimed

        user = User.objects.create_user(
            email=validated_data['email'],
            password=validated_data['password'],
            full_name=validated_data['full_name'],
            user_type=validated_data['user_type'],
            brand_name=brand_name
        )
        return user

class UserLoginSerializer(serializers.Serializer):
    email = serializers.EmailField()
    password = serializers.CharField(write_only=True)

class OTPVerificationSerializer(serializers.Serializer):
    email = serializers.EmailField()
    otp = serializers.CharField(max_length=6)

class OTPLoginSerializer(serializers.Serializer):
    email = serializers.EmailField()

class PasswordResetRequestSerializer(serializers.Serializer):
    email = serializers.EmailField()

class PasswordResetConfirmSerializer(serializers.Serializer):
    # The token comes from the URL, not the body. It used to be a required
    # field here too, which meant a request carrying only the new password
    # failed validation for a reason the caller could not see.
    password = serializers.CharField(write_only=True)

    def validate_password(self, value):
        # Pass the user so UserAttributeSimilarityValidator can reject
        # passwords that look like their own email or name.
        return run_password_validators(value, user=self.context.get('user'))

class UserProfileSerializer(serializers.ModelSerializer):
    about = serializers.CharField(required=False, allow_blank=True)
    open_time = serializers.CharField(required=False, allow_blank=True)
    close_time = serializers.CharField(required=False, allow_blank=True)
    store_active = serializers.BooleanField(required=False)
    banner_url = serializers.SerializerMethodField()

    class Meta:
        model = User
        fields = [
            'id',
            'email', 'full_name', 'user_type', 'brand_name', 'brand_slug',
            'about', 'open_time', 'close_time', 'store_active', 'banner', 'banner_url'
        ]
        read_only_fields = ['id', 'email', 'user_type', 'brand_slug', 'banner_url']

    def get_banner_url(self, obj):
        if obj.banner:
            request = self.context.get('request')
            if request:
                return request.build_absolute_uri(obj.banner.url)
            return obj.banner.url
        return None

    def validate_banner(self, value):
        if value and value.size > 100 * 1024:
            raise serializers.ValidationError("Banner image must be 100 KB or smaller.")
        return value

    def validate_brand_name(self, value):
        user = self.instance
        if user.user_type == 'seller':
            if not value:
                raise serializers.ValidationError("Brand name is required for sellers.")
            
            # Check if brand name contains only valid characters
            if not re.match(r'^[a-zA-Z0-9\s-]+$', value):
                raise serializers.ValidationError(
                    "Brand name can only contain letters, numbers, spaces, and hyphens."
                )
            
            # Check if brand slug is unique (excluding current user)
            slug = slugify(value)
            if User.objects.filter(brand_slug=slug).exclude(id=user.id).exists():
                raise serializers.ValidationError("This brand name is already taken.")
            
        return value

    def update(self, instance, validated_data):
        if instance.user_type == 'seller' and 'brand_name' in validated_data:
            validated_data['brand_slug'] = slugify(validated_data['brand_name'])
        return super().update(instance, validated_data) 

class UpdatePasswordSerializer(serializers.Serializer):
    old_password = serializers.CharField(required=True)
    new_password = serializers.CharField(required=True, min_length=8)

    def validate_new_password(self, value):
        return run_password_validators(value)

class BankDetailSerializer(serializers.ModelSerializer):
    class Meta:
        model = BankDetail
        fields = ['id', 'bank_code', 'bank_name', 'account_number', 'account_name']


class SellerStoreSerializer(serializers.ModelSerializer):
    products = serializers.SerializerMethodField()
    banner_url = serializers.SerializerMethodField()
    average_rating = serializers.SerializerMethodField()
    review_count = serializers.SerializerMethodField()

    class Meta:
        model = User
        fields = [
            'id', 'full_name', 'brand_name', 'brand_slug',
            'about', 'open_time', 'close_time', 'store_active', 'banner_url',
            'products', 'average_rating', 'review_count',
        ]

    def _rating_summary(self, obj):
        """
        Shop rating derived from the reviews on this seller's products.

        Derived rather than collected separately: a second, standalone
        "rate this seller" score would need its own eligibility rules and
        would inevitably disagree with the product ratings buyers can already
        see. Cached on the instance because both fields need the same query.
        """
        if not hasattr(obj, '_cached_rating_summary'):
            from django.db.models import Avg, Count
            from products.models import Review
            obj._cached_rating_summary = Review.objects.filter(
                product__owner=obj
            ).aggregate(avg=Avg('rating'), total=Count('id'))
        return obj._cached_rating_summary

    def get_average_rating(self, obj):
        # None, not 0, when unrated — "no reviews" and "rated zero" have to
        # stay distinguishable to the UI.
        avg = self._rating_summary(obj)['avg']
        return round(avg, 2) if avg is not None else None

    def get_review_count(self, obj):
        return self._rating_summary(obj)['total']

    def get_banner_url(self, obj):
        if obj.banner:
            request = self.context.get('request')
            if request:
                return request.build_absolute_uri(obj.banner.url)
            return obj.banner.url
        return None

    def get_products(self, obj):
        from products.serializers import ProductSerializer
        # Published only. This is a public storefront, so a seller's drafts
        # must not appear here — the product list and detail endpoints
        # already filter them out, and this was the remaining way in.
        products = obj.products.filter(is_published=True).order_by('-id')
        return ProductSerializer(products, many=True, context=self.context).data