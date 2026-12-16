from django.urls import path

from journeys import api

urlpatterns = [path("api/cities", api.cities), path("api/compare", api.compare)]
