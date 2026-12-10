/// <reference types="google.maps" />
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AdvancedMarker,
  APILoadingStatus,
  APIProvider,
  InfoWindow,
  Map as GoogleMap,
  Pin,
  useAdvancedMarkerRef,
  useApiIsLoaded,
  useApiLoadingStatus,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import {
  Bus,
  Compass,
  ExternalLink,
  Loader2,
  MapPin,
  Navigation,
  Route as RouteIcon,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import { api } from '../api';
import type { MapsGroundingResponse, School, TransportRoute } from '../types';

const GOOGLE_MAPS_API_KEY = (import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined) || '';
const INITIAL_VIEWPORT_CENTER: google.maps.LatLngLiteral = { lat: 5.6037, lng: -0.187 };

interface ResolvedMapPlace {
  id: string;
  label: string;
  address: string;
  position: google.maps.LatLngLiteral;
  kind: 'campus' | 'stop' | 'search' | 'user';
}

interface ComputedRouteSummary {
  routeName: string;
  distanceText: string;
  durationText: string;
  travelMode: 'DRIVING' | 'WALKING' | 'TRANSIT';
  waypointsCount: number;
}

function isQuotaError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err || '');
  return (
    msg.includes('OVER_QUERY_LIMIT') ||
    msg.includes('RESOURCE_EXHAUSTED') ||
    msg.includes('OverQuota') ||
    msg.includes('Quota') ||
    msg.includes('429')
  );
}

function reportQuotaIfNeeded(err: unknown) {
  if (isQuotaError(err)) {
    window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
  }
}

function formatDistance(meters?: number | null): string {
  if (!meters || meters <= 0) return 'N/A';
  if (meters >= 1000) return `${(meters / 1000).toFixed(1)} km`;
  return `${Math.round(meters)} m`;
}

function formatDuration(millis?: number | null): string {
  if (!millis || millis <= 0) return 'N/A';
  const totalMins = Math.round(millis / 60000);
  if (totalMins < 60) return `${Math.max(1, totalMins)} min`;
  const hrs = Math.floor(totalMins / 60);
  const mins = totalMins % 60;
  return mins > 0 ? `${hrs} hr ${mins} min` : `${hrs} hr`;
}

function PlaceMarkerWithInfo({
  place,
  selected,
  onSelect,
  onClose,
}: {
  place: ResolvedMapPlace;
  selected: boolean;
  onSelect: () => void;
  onClose: () => void;
}) {
  const [markerRef, marker] = useAdvancedMarkerRef();

  const colors =
    place.kind === 'campus'
      ? { background: '#047857', borderColor: '#064e3b', glyphColor: '#ffffff', glyph: 'S' }
      : place.kind === 'stop'
      ? { background: '#d97706', borderColor: '#92400e', glyphColor: '#ffffff', glyph: 'B' }
      : place.kind === 'user'
      ? { background: '#2563eb', borderColor: '#1e40af', glyphColor: '#ffffff', glyph: 'U' }
      : { background: '#0f172a', borderColor: '#020617', glyphColor: '#ffffff', glyph: 'P' };

  return (
    <>
      <AdvancedMarker
        ref={markerRef}
        position={place.position}
        title={place.label}
        onClick={onSelect}
      >
        <Pin
          background={colors.background}
          borderColor={colors.borderColor}
          glyphColor={colors.glyphColor}
          glyphText={colors.glyph}
        />
      </AdvancedMarker>
      {selected && marker && (
        <InfoWindow anchor={marker} onCloseClick={onClose} maxWidth={260}>
          <div className="p-1 text-slate-900 space-y-1">
            <p className="font-semibold text-xs leading-snug">{place.label}</p>
            <p className="text-[11px] text-slate-600 leading-snug">{place.address}</p>
            <p className="text-[10px] font-mono text-slate-400">
              {place.position.lat.toFixed(5)}, {place.position.lng.toFixed(5)}
            </p>
          </div>
        </InfoWindow>
      )}
    </>
  );
}

function CampusMapCanvas({
  school,
  routes,
  canViewTransport,
}: {
  school: School | null;
  routes: TransportRoute[];
  canViewTransport: boolean;
}) {
  const map = useMap();
  const isLoaded = useApiIsLoaded();
  const loadingStatus = useApiLoadingStatus();
  const placesLib = useMapsLibrary('places');
  const routesLib = useMapsLibrary('routes');

  const [campusPlace, setCampusPlace] = useState<ResolvedMapPlace | null>(null);
  const [searchedPlace, setSearchedPlace] = useState<ResolvedMapPlace | null>(null);
  const [userPlace, setUserPlace] = useState<ResolvedMapPlace | null>(null);
  const [stopMarkers, setStopMarkers] = useState<ResolvedMapPlace[]>([]);
  const [selectedMarkerId, setSelectedMarkerId] = useState<string | null>(null);

  const [searchInput, setSearchInput] = useState('');
  const [suggestions, setSuggestions] = useState<google.maps.places.AutocompleteSuggestion[]>([]);
  const [searchingPlaces, setSearchingPlaces] = useState(false);
  const sessionTokenRef = useRef<google.maps.places.AutocompleteSessionToken | null>(null);

  const [selectedRouteId, setSelectedRouteId] = useState<number | null>(null);
  const [travelMode, setTravelMode] = useState<'DRIVING' | 'WALKING' | 'TRANSIT'>('DRIVING');
  const [routeSummary, setRouteSummary] = useState<ComputedRouteSummary | null>(null);
  const [routeLoading, setRouteLoading] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [geoLoading, setGeoLoading] = useState(false);

  const polylinesRef = useRef<google.maps.Polyline[]>([]);

  const clearPolylines = useCallback(() => {
    for (const poly of polylinesRef.current) {
      poly.setMap(null);
    }
    polylinesRef.current = [];
  }, []);

  useEffect(() => {
    return () => {
      clearPolylines();
    };
  }, [clearPolylines]);

  // Resolve campus location dynamically via Places API (New) — zero hardcoded coordinates
  useEffect(() => {
    if (!placesLib || !map || campusPlace) return;
    let cancelled = false;
    const queryParts = [school?.name, school?.address, school?.district, 'Ghana'].filter(Boolean);
    const textQuery = queryParts.join(', ');
    if (!textQuery) return;

    placesLib.Place.searchByText({
      textQuery,
      fields: ['displayName', 'formattedAddress', 'location', 'viewport'],
      maxResultCount: 1,
    })
      .then((res) => {
        if (cancelled) return;
        const first = res.places?.[0];
        if (first?.location) {
          const lat = first.location.lat();
          const lng = first.location.lng();
          const resolved: ResolvedMapPlace = {
            id: 'campus-primary',
            label: first.displayName || school?.name || 'School Campus',
            address: first.formattedAddress || school?.district || 'Campus Location',
            position: { lat, lng },
            kind: 'campus',
          };
          setCampusPlace(resolved);
          setSelectedMarkerId(resolved.id);
          if (first.viewport) {
            map.fitBounds(first.viewport);
          } else {
            map.panTo(resolved.position);
            map.setZoom(14);
          }
        }
      })
      .catch((err) => {
        reportQuotaIfNeeded(err);
      });

    return () => {
      cancelled = true;
    };
  }, [placesLib, map, school, campusPlace]);

  // Places Autocomplete (New) with session token lifecycle
  useEffect(() => {
    if (!placesLib) return;
    const trimmed = searchInput.trim();
    if (!trimmed) {
      setSuggestions([]);
      return;
    }

    if (!sessionTokenRef.current) {
      sessionTokenRef.current = new placesLib.AutocompleteSessionToken();
    }

    let cancelled = false;
    setSearchingPlaces(true);
    const req: google.maps.places.AutocompleteRequest = {
      input: trimmed,
      sessionToken: sessionTokenRef.current,
    };

    const timer = window.setTimeout(() => {
      placesLib.AutocompleteSuggestion.fetchAutocompleteSuggestions(req)
        .then((res) => {
          if (!cancelled) {
            setSuggestions(res.suggestions || []);
          }
        })
        .catch((err) => {
          reportQuotaIfNeeded(err);
          if (!cancelled) setSuggestions([]);
        })
        .finally(() => {
          if (!cancelled) setSearchingPlaces(false);
        });
    }, 220);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [placesLib, searchInput]);

  const computeAndDrawRoute = useCallback(
    async (
      origin: google.maps.LatLngLiteral,
      destination: google.maps.LatLngLiteral,
      intermediates: google.maps.LatLngLiteral[],
      label: string,
      mode: 'DRIVING' | 'WALKING' | 'TRANSIT'
    ) => {
      if (!routesLib || !map) {
        setStatusMessage('Routes service is still initializing.');
        return;
      }

      setRouteLoading(true);
      setStatusMessage(null);
      clearPolylines();

      try {
        const request: google.maps.routes.ComputeRoutesRequest = {
          origin,
          destination,
          intermediates:
            mode === 'TRANSIT' || intermediates.length === 0
              ? undefined
              : intermediates.map((loc) => ({ location: loc })),
          travelMode: mode as google.maps.TravelMode,
          fields: ['path', 'distanceMeters', 'durationMillis', 'localizedValues', 'viewport'],
        };

        const response = await routesLib.Route.computeRoutes(request);
        const route = response.routes?.[0];
        if (!route) {
          setRouteSummary(null);
          setStatusMessage('No drivable or transit route could be returned for the selected points.');
          return;
        }

        const newPolylines = route.createPolylines({
          polylineOptions: {
            strokeColor: '#047857',
            strokeOpacity: 0.9,
            strokeWeight: 5,
          },
        });
        for (const poly of newPolylines) {
          poly.setMap(map);
        }
        polylinesRef.current = newPolylines;

        if (route.viewport) {
          map.fitBounds(route.viewport);
        }

        setRouteSummary({
          routeName: label,
          distanceText: route.localizedValues?.distance || formatDistance(route.distanceMeters),
          durationText: route.localizedValues?.duration || formatDuration(route.durationMillis),
          travelMode: mode,
          waypointsCount: intermediates.length + 2,
        });
      } catch (err) {
        reportQuotaIfNeeded(err);
        setStatusMessage(
          err instanceof Error ? err.message : 'Unable to calculate route. Please check your connection or quota.'
        );
      } finally {
        setRouteLoading(false);
      }
    },
    [routesLib, map, clearPolylines]
  );

  const handleSelectPrediction = useCallback(
    async (suggestion: google.maps.places.AutocompleteSuggestion) => {
      if (!placesLib || !suggestion.placePrediction) return;
      try {
        const place = suggestion.placePrediction.toPlace();
        await place.fetchFields({
          fields: ['displayName', 'formattedAddress', 'location', 'viewport'],
        });
        sessionTokenRef.current = null;
        setSuggestions([]);
        setSearchInput('');

        if (!place.location) {
          setStatusMessage('Selected place does not include coordinates.');
          return;
        }

        const chosen: ResolvedMapPlace = {
          id: `search-${Date.now()}`,
          label: place.displayName || suggestion.placePrediction.text.text,
          address: place.formattedAddress || suggestion.placePrediction.text.text,
          position: { lat: place.location.lat(), lng: place.location.lng() },
          kind: 'search',
        };
        setSearchedPlace(chosen);
        setStopMarkers([]);
        setSelectedRouteId(null);
        setSelectedMarkerId(chosen.id);

        if (campusPlace && routesLib) {
          await computeAndDrawRoute(
            chosen.position,
            campusPlace.position,
            [],
            `To ${campusPlace.label}`,
            travelMode
          );
        } else if (map) {
          if (place.viewport) map.fitBounds(place.viewport);
          else {
            map.panTo(chosen.position);
            map.setZoom(14);
          }
        }
      } catch (err) {
        reportQuotaIfNeeded(err);
        setStatusMessage(err instanceof Error ? err.message : 'Failed to fetch selected place details.');
      }
    },
    [placesLib, campusPlace, routesLib, map, travelMode, computeAndDrawRoute]
  );

  const handlePlotBusRoute = useCallback(
    async (busRoute: TransportRoute) => {
      if (!placesLib || !map) return;
      setSelectedRouteId(busRoute.id);
      setRouteLoading(true);
      setStatusMessage(null);
      clearPolylines();

      try {
        const rawStops = busRoute.stops
          .split(/[·,>-]+/)
          .map((s) => s.trim())
          .filter(Boolean);

        if (rawStops.length === 0) {
          setStatusMessage('This bus route has no listed stops to resolve.');
          setRouteLoading(false);
          return;
        }

        const regionHint = school?.district || 'Accra, Ghana';
        const resolvedStops: ResolvedMapPlace[] = [];

        for (let i = 0; i < rawStops.length; i++) {
          const stopName = rawStops[i];
          const isCampusKeyword = stopName.toLowerCase() === 'campus' && campusPlace;
          if (isCampusKeyword && campusPlace) {
            resolvedStops.push({
              ...campusPlace,
              id: `stop-${busRoute.id}-${i}`,
              kind: 'campus',
            });
            continue;
          }

          const res = await placesLib.Place.searchByText({
            textQuery: `${stopName}, ${regionHint}`,
            fields: ['displayName', 'formattedAddress', 'location'],
            maxResultCount: 1,
          });

          const match = res.places?.[0];
          if (match?.location) {
            resolvedStops.push({
              id: `stop-${busRoute.id}-${i}`,
              label: `${stopName} (Stop ${i + 1})`,
              address: match.formattedAddress || match.displayName || stopName,
              position: { lat: match.location.lat(), lng: match.location.lng() },
              kind: 'stop',
            });
          }
        }

        if (resolvedStops.length === 0) {
          setStatusMessage('Could not geocode stops via Places API. Try refining stop names with city/district landmarks.');
          setRouteLoading(false);
          return;
        }

        setStopMarkers(resolvedStops);
        setSelectedMarkerId(resolvedStops[0].id);

        if (resolvedStops.length >= 2) {
          const origin = resolvedStops[0].position;
          const destination = resolvedStops[resolvedStops.length - 1].position;
          const intermediates = resolvedStops.slice(1, -1).map((s) => s.position);
          await computeAndDrawRoute(origin, destination, intermediates, busRoute.route_name, travelMode);
        } else {
          map.panTo(resolvedStops[0].position);
          map.setZoom(14);
          setRouteSummary(null);
        }
      } catch (err) {
        reportQuotaIfNeeded(err);
        setStatusMessage(err instanceof Error ? err.message : 'Unable to map school bus route.');
      } finally {
        setRouteLoading(false);
      }
    },
    [placesLib, map, school, campusPlace, travelMode, clearPolylines, computeAndDrawRoute]
  );

  const handleUseCurrentLocation = useCallback(() => {
    if (!navigator.geolocation) {
      setStatusMessage('Browser geolocation is unavailable in this environment.');
      return;
    }
    setGeoLoading(true);
    setStatusMessage(null);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        setGeoLoading(false);
        const coords: google.maps.LatLngLiteral = {
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
        };
        const currentPlace: ResolvedMapPlace = {
          id: 'user-current-location',
          label: 'Your Current Location',
          address: 'Browser GPS Position',
          position: coords,
          kind: 'user',
        };
        setUserPlace(currentPlace);
        setSelectedMarkerId(currentPlace.id);
        if (campusPlace && routesLib) {
          await computeAndDrawRoute(
            coords,
            campusPlace.position,
            [],
            `Commute to ${campusPlace.label}`,
            travelMode
          );
        } else if (map) {
          map.panTo(coords);
          map.setZoom(14);
        }
      },
      (geoErr) => {
        setGeoLoading(false);
        setStatusMessage(`Location permission declined or unavailable (${geoErr.message}).`);
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  }, [campusPlace, routesLib, map, travelMode, computeAndDrawRoute]);

  const allMarkers: ResolvedMapPlace[] = [
    ...(campusPlace ? [campusPlace] : []),
    ...(searchedPlace ? [searchedPlace] : []),
    ...(userPlace ? [userPlace] : []),
    ...stopMarkers.filter((s) => s.kind !== 'campus'),
  ];

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
      {/* Left Control & Bus Routes Rail */}
      <div className="lg:col-span-4 space-y-4">
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3 shadow-2xs">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <MapPin className="w-4 h-4 text-[#047857] dark:text-emerald-400" />
              <span>Find Pickup Stop or Landmark</span>
            </h2>
            <button
              type="button"
              onClick={handleUseCurrentLocation}
              disabled={geoLoading || !isLoaded}
              className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold text-[#047857] dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/60 hover:bg-emerald-100 rounded-lg border border-emerald-200 dark:border-emerald-800 disabled:opacity-50"
              title="Uses your browser location only on click; not saved."
            >
              {geoLoading ? <Loader2 className="w-3 h-3 animate-spin" /> : <Compass className="w-3 h-3" />}
              <span>My Location</span>
            </button>
          </div>

          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5 pointer-events-none" />
            <input
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search neighborhood, bus stop, or landmark..."
              className="w-full pl-9 pr-8 py-2 text-xs bg-[#faf8f3] dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white focus:outline-none focus:ring-1 focus:ring-[#047857]"
            />
            {searchInput && (
              <button
                type="button"
                onClick={() => {
                  setSearchInput('');
                  setSuggestions([]);
                }}
                aria-label="Clear place search"
                className="absolute right-2.5 top-2.5 text-slate-400 hover:text-slate-600"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {searchingPlaces && (
            <p className="text-[11px] text-slate-500 flex items-center gap-1.5">
              <Loader2 className="w-3 h-3 animate-spin text-[#047857]" />
              <span>Searching Google Places...</span>
            </p>
          )}

          {suggestions.length > 0 && (
            <ul className="border border-slate-200 dark:border-slate-700 rounded-lg divide-y divide-slate-100 dark:divide-slate-800 max-h-48 overflow-y-auto bg-white dark:bg-slate-900">
              {suggestions.map((s, idx) => (
                <li key={idx}>
                  <button
                    type="button"
                    onClick={() => handleSelectPrediction(s)}
                    className="w-full text-left px-3 py-2 text-xs text-slate-700 dark:text-slate-200 hover:bg-emerald-50/70 dark:hover:bg-slate-800 flex items-start gap-2"
                  >
                    <MapPin className="w-3.5 h-3.5 text-[#047857] shrink-0 mt-0.5" />
                    <span>{s.placePrediction?.text.text}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}

          {/* Travel Mode Selector */}
          <div className="pt-1">
            <span className="block text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1.5">
              Route Travel Mode
            </span>
            <div className="grid grid-cols-3 gap-1.5">
              {(['DRIVING', 'TRANSIT', 'WALKING'] as const).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setTravelMode(mode)}
                  className={`px-2 py-1.5 text-[11px] font-semibold rounded-lg border transition-colors ${
                    travelMode === mode
                      ? 'bg-[#047857] text-white border-[#047857]'
                      : 'bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700 hover:bg-slate-50'
                  }`}
                >
                  {mode === 'DRIVING' ? 'Bus / Drive' : mode === 'TRANSIT' ? 'Public Transit' : 'Walking'}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Computed Route Telemetry Card */}
        {routeSummary && (
          <div className="bg-emerald-50/70 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 rounded-xl p-4 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-[#047857] dark:text-emerald-300 flex items-center gap-1.5">
                <Navigation className="w-3.5 h-3.5" />
                <span>Active Route Summary</span>
              </span>
              <button
                type="button"
                onClick={() => {
                  clearPolylines();
                  setRouteSummary(null);
                  setStopMarkers([]);
                }}
                className="text-[11px] text-slate-500 hover:text-slate-800 dark:hover:text-white underline"
              >
                Clear route
              </button>
            </div>
            <p className="font-display font-bold text-sm text-slate-900 dark:text-white">{routeSummary.routeName}</p>
            <div className="grid grid-cols-2 gap-2 pt-1">
              <div className="bg-white/90 dark:bg-slate-900 rounded-lg p-2 border border-emerald-100 dark:border-emerald-900">
                <p className="text-[10px] text-slate-500">Total Distance</p>
                <p className="font-mono text-sm font-bold text-slate-900 dark:text-white">{routeSummary.distanceText}</p>
              </div>
              <div className="bg-white/90 dark:bg-slate-900 rounded-lg p-2 border border-emerald-100 dark:border-emerald-900">
                <p className="text-[10px] text-slate-500">Estimated Time</p>
                <p className="font-mono text-sm font-bold text-slate-900 dark:text-white">{routeSummary.durationText}</p>
              </div>
            </div>
          </div>
        )}

        {/* Registered School Bus Routes */}
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3 shadow-2xs">
          <div className="flex items-center justify-between">
            <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Bus className="w-4 h-4 text-[#047857] dark:text-emerald-400" />
              <span>School Bus Transit Routes</span>
            </h3>
            {routeLoading && <Loader2 className="w-4 h-4 animate-spin text-[#047857]" />}
          </div>

          {!canViewTransport ? (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Transport route schedules require transport view permissions. You can still search pickup landmarks above.
            </p>
          ) : routes.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              No school bus routes have been added yet in Campus Operations → Transport.
            </p>
          ) : (
            <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
              {routes.map((r) => {
                const active = selectedRouteId === r.id;
                return (
                  <button
                    key={r.id}
                    type="button"
                    disabled={routeLoading || !isLoaded}
                    onClick={() => handlePlotBusRoute(r)}
                    className={`w-full text-left p-3 rounded-lg border transition-colors ${
                      active
                        ? 'border-[#047857] bg-emerald-50/50 dark:bg-emerald-950/40'
                        : 'border-slate-200 dark:border-slate-700 hover:border-emerald-400 bg-[#faf8f3]/50 dark:bg-slate-800/50'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-xs text-slate-900 dark:text-white">{r.route_name}</span>
                      <span className="font-mono text-[10px] text-[#047857] dark:text-emerald-400 flex items-center gap-1">
                        <RouteIcon className="w-3 h-3" />
                        <span>Plot</span>
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">{r.stops || 'No stops listed'}</p>
                    <p className="text-[10px] font-mono text-slate-400 mt-1">
                      {r.vehicle_no} · {r.driver_name}
                    </p>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Right Interactive Map Container (explicit CSS height prevents CF2 collapse) */}
      <div className="lg:col-span-8 space-y-3">
        {(loadingStatus === APILoadingStatus.FAILED || loadingStatus === APILoadingStatus.AUTH_FAILURE) && (
          <div className="bg-red-50 border border-red-200 text-red-800 text-xs px-4 py-3 rounded-lg">
            Unable to initialize Google Maps Platform. Please verify your API key restrictions or network connection.
          </div>
        )}
        {statusMessage && (
          <div className="bg-amber-50 dark:bg-amber-950/50 border border-amber-200 dark:border-amber-800 text-amber-900 dark:text-amber-200 text-xs px-4 py-3 rounded-lg">
            {statusMessage}
          </div>
        )}

        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden shadow-xs h-[460px] lg:h-[540px] relative">
          <GoogleMap
            mapId="DEMO_MAP_ID"
            internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
            defaultCenter={INITIAL_VIEWPORT_CENTER}
            defaultZoom={7}
            gestureHandling="greedy"
            className="w-full h-full"
          >
            {allMarkers.map((place) => (
              <PlaceMarkerWithInfo
                key={place.id}
                place={place}
                selected={selectedMarkerId === place.id}
                onSelect={() => setSelectedMarkerId(place.id)}
                onClose={() => setSelectedMarkerId(null)}
              />
            ))}
          </GoogleMap>
        </div>
        <p className="text-[11px] text-slate-500 dark:text-slate-400">
          Location permission is requested only when you click “My Location”. All place coordinates and route paths are fetched live from Google Maps Platform.
        </p>
      </div>
    </div>
  );
}

function MapsGroundedAssistantPanel({ school }: { school: School | null }) {
  const [query, setQuery] = useState('');
  const [latLng, setLatLng] = useState<{ latitude: number; longitude: number } | null>(null);
  const [geoBusy, setGeoBusy] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<MapsGroundingResponse | null>(null);

  function requestGeo() {
    if (!navigator.geolocation) {
      setError('Geolocation is not supported in this browser.');
      return;
    }
    setGeoBusy(true);
    setError(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLatLng({
          latitude: Number(pos.coords.latitude.toFixed(6)),
          longitude: Number(pos.coords.longitude.toFixed(6)),
        });
        setGeoBusy(false);
      },
      (err) => {
        setError(err.message || 'Location permission declined.');
        setGeoBusy(false);
      },
      { enableHighAccuracy: false, timeout: 8000 }
    );
  }

  async function submit(e?: React.FormEvent, qOverride?: string) {
    e?.preventDefault();
    const text = (qOverride ?? query).trim();
    if (!text || loading) return;
    if (qOverride) setQuery(text);
    setLoading(true);
    setError(null);
    try {
      const data = await api.mapsGrounding({ query: text, latLng });
      setResult(data);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to query Google Maps assistant.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div>
          <span className="font-mono text-[10px] uppercase tracking-wider text-[#047857] dark:text-emerald-400">
            Google Maps Grounding · gemini-4-hydrogen
          </span>
          <h3 className="font-display text-sm font-bold text-slate-900 dark:text-white flex items-center gap-1.5 mt-0.5">
            <Sparkles className="w-4 h-4 text-[#047857]" />
            <span>Nearby Services, Clinics &amp; Transit Place Finder</span>
          </h3>
        </div>
        <button
          type="button"
          onClick={requestGeo}
          disabled={geoBusy}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-[#faf8f3] dark:bg-slate-800 border border-slate-200 dark:border-slate-700 hover:border-[#047857] text-slate-700 dark:text-slate-200 shrink-0"
        >
          {geoBusy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <MapPin className="w-3.5 h-3.5 text-[#047857]" />}
          <span>{latLng ? `${latLng.latitude}, ${latLng.longitude}` : 'Attach My Location'}</span>
        </button>
      </div>

      <form onSubmit={(e) => submit(e)} className="flex flex-col sm:flex-row gap-2">
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={`Ask about places near ${school?.name || 'campus'} (e.g. nearest clinic, pharmacy, bookshop, bus station)...`}
          className="flex-1 px-3 py-2 text-xs bg-[#faf8f3] dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-white"
        />
        <button
          type="submit"
          disabled={loading || !query.trim()}
          className="inline-flex items-center justify-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#047857] hover:bg-[#065f46] rounded-lg disabled:opacity-50 shrink-0"
        >
          {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Search className="w-3.5 h-3.5" />}
          <span>{loading ? 'Searching Maps...' : 'Find Places'}</span>
        </button>
      </form>

      <div className="flex flex-wrap gap-1.5">
        {[
          'Nearest pediatric clinics or hospitals for school emergencies',
          'Stationery stores and textbook suppliers nearby',
          'Public transit stops and safe pickup points around campus',
        ].map((preset) => (
          <button
            key={preset}
            type="button"
            onClick={() => submit(undefined, preset)}
            className="text-[11px] px-2.5 py-1 rounded-md bg-[#faf8f3] dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-[#047857]"
          >
            {preset}
          </button>
        ))}
      </div>

      {error && (
        <div className="p-3 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900 text-xs text-amber-800 dark:text-amber-200 flex items-center justify-between gap-2">
          <span>{error}</span>
          <button type="button" onClick={() => setError(null)} aria-label="Dismiss notice" className="p-0.5 rounded hover:bg-amber-100 dark:hover:bg-amber-900/40 shrink-0">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {result && (
        <div className="space-y-3">
          <div className="p-3.5 rounded-lg bg-[#faf8f3] dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 text-xs text-slate-800 dark:text-slate-100 whitespace-pre-wrap leading-relaxed">
            {result.answer}
          </div>
          {result.places.length > 0 && (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {result.places.map((pl, idx) => (
                <div
                  key={idx}
                  className="p-3 rounded-lg bg-[#faf8f3] dark:bg-slate-800 border border-slate-200 dark:border-slate-700 space-y-1.5"
                >
                  <a
                    href={pl.uri}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex items-center justify-between gap-2 text-xs font-bold text-[#047857] dark:text-emerald-300 hover:underline"
                  >
                    <span className="truncate">{pl.title}</span>
                    <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                  </a>
                  {pl.reviewSnippets.slice(0, 2).map((s, sIdx) => (
                    <p key={sIdx} className="text-[11px] text-slate-600 dark:text-slate-300 line-clamp-2">
                      “{s}”
                    </p>
                  ))}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export function CampusMapView({
  school,
  canViewTransport = true,
}: {
  school: School | null;
  canViewTransport?: boolean;
}) {
  const [routes, setRoutes] = useState<TransportRoute[]>([]);

  useEffect(() => {
    if (!canViewTransport) {
      setRoutes([]);
      return;
    }
    api
      .getTransportRoutes()
      .then((data) => setRoutes(data))
      .catch(() => setRoutes([]));
  }, [canViewTransport]);

  return (
    <div className="space-y-5">
      {!GOOGLE_MAPS_API_KEY ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-8 text-center max-w-xl mx-auto space-y-3">
          <MapPin className="w-8 h-8 text-[#047857] mx-auto" />
          <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
            Google Maps Interactive Embed Key Not Configured
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Configure <code className="font-mono text-xs px-1.5 py-0.5 bg-slate-100 dark:bg-slate-800 rounded">VITE_GOOGLE_MAPS_API_KEY</code> in your environment secrets to enable interactive map pins, or use the live Google Maps Grounding assistant below.
          </p>
        </div>
      ) : (
        <APIProvider apiKey={GOOGLE_MAPS_API_KEY} libraries={['places', 'routes', 'marker']}>
          <CampusMapCanvas school={school} routes={routes} canViewTransport={canViewTransport} />
        </APIProvider>
      )}
      <MapsGroundedAssistantPanel school={school} />
    </div>
  );
}
