import os
from types import SimpleNamespace
from unittest.mock import patch

from django.test import SimpleTestCase, override_settings

from .views import _decrypt_secret, _encrypt_secret, developer_access_allowed


@override_settings(DEVELOPER_ADMIN_EMAIL="developer@example.test")
class DeveloperAccessTests(SimpleTestCase):
    def test_only_matching_active_superuser_is_allowed(self):
        user = SimpleNamespace(
            is_authenticated=True,
            is_active=True,
            is_superuser=True,
            email=" Developer@Example.Test ",
        )
        self.assertTrue(developer_access_allowed(user))

    def test_staff_or_different_email_is_denied(self):
        user = SimpleNamespace(
            is_authenticated=True,
            is_active=True,
            is_superuser=False,
            email="developer@example.test",
        )
        self.assertFalse(developer_access_allowed(user))
        user.is_superuser = True
        user.email = "other@example.test"
        self.assertFalse(developer_access_allowed(user))

    @override_settings(DEVELOPER_ADMIN_EMAIL="")
    def test_access_fails_closed_without_allowlisted_email(self):
        user = SimpleNamespace(
            is_authenticated=True,
            is_active=True,
            is_superuser=True,
            email="developer@example.test",
        )
        self.assertFalse(developer_access_allowed(user))

    def test_secret_envelope_round_trips_with_shared_master_key(self):
        with patch.dict(os.environ, {"ENCRYPTION_MASTER_KEY": "stable-shared-key-for-tests-123456"}):
            encrypted = _encrypt_secret("provider-secret")
            self.assertTrue(encrypted.startswith("enc:v1:"))
            self.assertEqual(_decrypt_secret(encrypted), "provider-secret")
