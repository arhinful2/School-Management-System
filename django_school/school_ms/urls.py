from django.urls import include, path

urlpatterns = [
    path("developer/", include("developer_portal.urls")),
    path("api/", include("academics.urls")),
]
