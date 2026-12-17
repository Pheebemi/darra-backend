"""URL config for tests: the admin mounted somewhere other than /admin/, like production's ADMIN_URL."""
from django.contrib import admin
from django.urls import path

urlpatterns = [path('arrad/', admin.site.urls)]
