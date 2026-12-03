import { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { Search } from 'lucide-react';
import {
  fallbackCenter,
  getDrivingRoute,
  parseCoordinates,
  searchLocation
} from '../lib/mapRoutes';

const routeColors = [
  '#2563eb',
  '#ea580c',
  '#16a34a',
  '#9333ea',
  '#db2777',
  '#0891b2',
  '#ca8a04',
  '#4f46e5',
  '#0f766e',
  '#be123c',
  '#7c3aed',
  '#0369a1'
];

const liveTripStatuses = new Set(['outbound', 'at_destination', 'returning']);
const clearedCompletedTripStorageKey = 'live-track-cleared-completed-trip-ids';

const getTripStatusLabel = (status) => ({
  outbound: 'En route to destination',
  at_destination: 'At destination',
  returning: 'Returning to pickup'
}[status] || String(status || '—').replaceAll('_', ' '));

const formatLocationTime = (value) => {
  if (!value) return 'Waiting for GPS update';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'GPS update time unavailable';
  return `GPS updated ${new Intl.DateTimeFormat('en', {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit'
  }).format(date)}`;
};

const normalizePhoneNumber = (value) => {
  const phoneNumber = String(value || '').trim().replace(/[\s().-]/g, '');
  return /^\+?\d{7,15}$/.test(phoneNumber) ? phoneNumber : null;
};

const toRadians = (degrees) => degrees * Math.PI / 180;

const getDistanceMeters = (left, right) => {
  const earthRadiusMeters = 6371000;
  const latitudeDelta = toRadians(right[0] - left[0]);
  const longitudeDelta = toRadians(right[1] - left[1]);
  const leftLatitude = toRadians(left[0]);
  const rightLatitude = toRadians(right[0]);
  const a = Math.sin(latitudeDelta / 2) ** 2
    + Math.cos(leftLatitude) * Math.cos(rightLatitude) * Math.sin(longitudeDelta / 2) ** 2;
  return earthRadiusMeters * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
};

const getPointSegmentDistanceMeters = (point, start, end) => {
  const latitudeScale = Math.cos(toRadians((start[0] + end[0] + point[0]) / 3));
  const px = point[1] * latitudeScale;
  const py = point[0];
  const sx = start[1] * latitudeScale;
  const sy = start[0];
  const ex = end[1] * latitudeScale;
  const ey = end[0];
  const dx = ex - sx;
  const dy = ey - sy;
  if (!dx && !dy) return getDistanceMeters(point, start);

  const lengthSquared = dx * dx + dy * dy;
  const ratio = Math.max(0, Math.min(1, ((px - sx) * dx + (py - sy) * dy) / lengthSquared));
  const nearest = [
    sy + ratio * dy,
    sx + ratio * dx / latitudeScale
  ];
  return getDistanceMeters(point, nearest);
};

const getDistanceFromRouteMeters = (point, routeCoordinates) => {
  if (!point || !Array.isArray(routeCoordinates) || routeCoordinates.length < 2) return null;
  return routeCoordinates.slice(1).reduce((distance, end, index) => (
    Math.min(distance, getPointSegmentDistanceMeters(point, routeCoordinates[index], end))
  ), Infinity);
};

const createMapMarkerIcon = (className) => L.divIcon({
  className,
  html: '<span><i></i></span>',
  iconSize: [32, 32],
  iconAnchor: [16, 16],
  popupAnchor: [0, -16]
});

const createPopup = (trip, label) => {
  const content = document.createElement('div');
  content.className = 'live-map-popup';
  const title = document.createElement('strong');
  title.textContent = trip.routeLabel;
  const detail = document.createElement('div');
  detail.textContent = label;
  const driver = document.createElement('div');
  driver.textContent = `Driver: ${trip.driverName}`;
  const vehicle = document.createElement('div');
  vehicle.textContent = `Vehicle: ${trip.vehicleLabel}`;
  const status = document.createElement('div');
  status.textContent = `Status: ${trip.statusLabel}`;
  const phoneNumber = normalizePhoneNumber(trip.driverPhone);
  content.append(title, detail, driver, vehicle, status);

  if (trip.isMaintenance) {
    const caution = document.createElement('div');
    caution.className = 'live-map-maintenance-warning';
    caution.textContent = `CAUTION: Under maintenance${trip.maintenanceReason ? ` — ${trip.maintenanceReason}` : ''}`;
    content.append(caution);

    const description = document.createElement('details');
    description.className = 'live-map-maintenance-description';
    const summary = document.createElement('summary');
    summary.textContent = 'View maintenance description';
    description.append(summary);

    const reason = document.createElement('div');
    reason.className = 'live-map-maintenance-detail';
    reason.textContent = `Reason: ${trip.maintenanceReason || 'Vehicle issue'}`;
    description.append(reason);

    if (trip.maintenanceNote) {
      const note = document.createElement('div');
      note.className = 'live-map-maintenance-detail';
      note.textContent = `Description: ${trip.maintenanceNote}`;
      description.append(note);
    }

    content.append(description);
  }

  if (phoneNumber) {
    const phone = document.createElement('div');
    phone.textContent = `Phone: ${trip.driverPhone}`;
    const callLink = document.createElement('a');
    callLink.className = 'live-map-call-button';
    callLink.href = `tel:${phoneNumber}`;
    callLink.textContent = 'Call driver';
    callLink.setAttribute('aria-label', `Call driver ${trip.driverName} at ${phoneNumber}`);
    content.append(phone, callLink);
  }

  return content;
};

const easeInOutCubic = (value) => (
  value < 0.5
    ? 4 * value * value * value
    : 1 - ((-2 * value + 2) ** 3) / 2
);

function LiveTripsMap({
  schedules,
  locations,
  profiles,
  vehicles,
  showMapWhenEmpty = false,
  showCompletedTripClear = false
}) {
  const mapContainerRef = useRef(null);
  const mapRef = useRef(null);
  const layerRef = useRef(null);
  const markerRef = useRef(new Map());
  const markerAnimationRef = useRef(new Map());
  const plannedRouteCacheRef = useRef(new Map());
  const reroutedRouteCacheRef = useRef(new Map());
  const initialBoundsKeyRef = useRef('');
  const geocodeCacheRef = useRef(new Map());
  const [routeResults, setRouteResults] = useState([]);
  const [mapSizeReady, setMapSizeReady] = useState(false);
  const [routesLoading, setRoutesLoading] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedTripId, setSelectedTripId] = useState(null);
  const [clearedCompletedTripState, setClearedCompletedTripState] = useState(() => {
    try {
      const savedIds = JSON.parse(localStorage.getItem(clearedCompletedTripStorageKey) || '[]');
      return {
        ids: new Set(Array.isArray(savedIds) ? savedIds.filter((id) => typeof id === 'string') : []),
        error: ''
      };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      return {
        ids: new Set(),
        error: `Could not restore cleared trips from this browser: ${message}`
      };
    }
  });
  const { ids: clearedCompletedTripIds, error: clearError } = clearedCompletedTripState;

  const trips = useMemo(() => {
    const latestLocationByTrip = new Map();
    locations.forEach((location) => {
      const hasCoordinates = location.latitude !== null
        && location.latitude !== undefined
        && location.longitude !== null
        && location.longitude !== undefined
        && Number.isFinite(Number(location.latitude))
        && Number.isFinite(Number(location.longitude));
      if (hasCoordinates && !latestLocationByTrip.has(location.trip_schedule_id)) {
        latestLocationByTrip.set(location.trip_schedule_id, location);
      }
    });

    const activeSchedules = schedules
      .filter((trip) => liveTripStatuses.has(trip.status))
      .sort((left, right) => String(left.id).localeCompare(String(right.id)));

    return activeSchedules.map((trip, index) => {
      const location = latestLocationByTrip.get(trip.id);
      const isReturning = trip.status === 'returning';
      const origin = isReturning ? trip.destination : trip.origin;
      const destination = isReturning ? trip.origin : trip.destination;
      const assignedDriver = profiles.find((profile) => profile.id === trip.driver_id);
      const assignedVehicle = vehicles.find((vehicle) => vehicle.id === trip.vehicle_id);

      return {
        id: trip.id,
        routeLabel: [origin, destination].filter(Boolean).join(' → ') || 'Route not set',
        origin: origin || '',
        destination: destination || '',
        status: trip.status,
        statusLabel: getTripStatusLabel(trip.status),
        driverName: assignedDriver?.full_name || trip.driver_name || 'Driver not assigned',
        driverPhone: assignedDriver?.phone_number || trip.driver_phone || '',
        vehicleLabel: trip.vehicle_plate_number || assignedVehicle?.plate_number || 'Vehicle not assigned',
        isMaintenance: assignedVehicle?.status === 'under_maintenance',
        maintenanceReason: assignedVehicle?.maintenance_reason || '',
        maintenanceNote: assignedVehicle?.maintenance_note || '',
        driverLocation: location ? [Number(location.latitude), Number(location.longitude)] : null,
        recordedAt: location?.recorded_at || null,
        color: routeColors[index % routeColors.length]
      };
    });
  }, [locations, profiles, schedules, vehicles]);
  const routeTrips = useMemo(() => {
    const latestLocationByTrip = new Map();
    locations.forEach((location) => {
      const latitude = Number(location.latitude);
      const longitude = Number(location.longitude);
      if (
        Number.isFinite(latitude)
        && Number.isFinite(longitude)
        && !latestLocationByTrip.has(location.trip_schedule_id)
      ) {
        latestLocationByTrip.set(location.trip_schedule_id, {
          coordinates: [latitude, longitude],
          recordedAt: location.recorded_at || null
        });
      }
    });

    return schedules
      .filter((trip) => liveTripStatuses.has(trip.status))
      .sort((left, right) => String(left.id).localeCompare(String(right.id)))
      .map((trip, index) => {
        const isReturning = trip.status === 'returning';
        const latestLocation = latestLocationByTrip.get(trip.id);
        return {
          id: trip.id,
          origin: isReturning ? trip.destination : trip.origin,
          destination: isReturning ? trip.origin : trip.destination,
          driverLocation: latestLocation?.coordinates || null,
          recordedAt: latestLocation?.recordedAt || null,
          color: routeColors[index % routeColors.length]
        };
      });
  }, [locations, schedules]);

  const normalizedSearch = searchQuery.trim().toLowerCase();
  const completedTrips = useMemo(() => (showCompletedTripClear
    ? schedules
      .filter((trip) => trip.status === 'completed' && !clearedCompletedTripIds.has(trip.id))
      .map((trip) => {
        const assignedDriver = profiles.find((profile) => profile.id === trip.driver_id);
        const assignedVehicle = vehicles.find((vehicle) => vehicle.id === trip.vehicle_id);

        return {
          id: trip.id,
          routeLabel: [trip.origin, trip.destination].filter(Boolean).join(' → ') || 'Route not set',
          driverName: assignedDriver?.full_name || trip.driver_name || 'Driver not assigned',
          vehicleLabel: trip.vehicle_plate_number || assignedVehicle?.plate_number || 'Vehicle not assigned'
        };
      })
    : []), [clearedCompletedTripIds, profiles, schedules, showCompletedTripClear, vehicles]);
  const visibleTrips = useMemo(() => trips.filter((trip) => (
    `${trip.driverName} ${trip.vehicleLabel}`.toLowerCase().includes(normalizedSearch)
  )), [normalizedSearch, trips]);
  const visibleCompletedTrips = useMemo(() => completedTrips.filter((trip) => (
    `${trip.driverName} ${trip.vehicleLabel}`.toLowerCase().includes(normalizedSearch)
  )), [completedTrips, normalizedSearch]);
  const hasTrips = trips.length > 0;
  const animateMarkerTo = (tripId, marker, nextPosition, duration = 900) => {
    const currentAnimation = markerAnimationRef.current.get(tripId);
    if (currentAnimation) cancelAnimationFrame(currentAnimation);

    const startPosition = marker.getLatLng();
    const from = [startPosition.lat, startPosition.lng];
    const startTime = performance.now();

    const animate = (time) => {
      const progress = Math.min(1, (time - startTime) / duration);
      const easedProgress = easeInOutCubic(progress);
      marker.setLatLng([
        from[0] + (nextPosition[0] - from[0]) * easedProgress,
        from[1] + (nextPosition[1] - from[1]) * easedProgress
      ]);
      if (progress < 1) {
        markerAnimationRef.current.set(tripId, requestAnimationFrame(animate));
      } else {
        markerAnimationRef.current.delete(tripId);
      }
    };

    markerAnimationRef.current.set(tripId, requestAnimationFrame(animate));
  };
  const handleClearCompletedTrip = (tripId) => {
    const nextIds = new Set(clearedCompletedTripIds).add(tripId);
    try {
      localStorage.setItem(clearedCompletedTripStorageKey, JSON.stringify([...nextIds]));
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      setClearedCompletedTripState((current) => ({
        ...current,
        error: `Could not save this trip as cleared: ${message}`
      }));
      return;
    }
    setClearedCompletedTripState({ ids: nextIds, error: '' });
  };
  const handleClearAllCompletedTrips = () => {
    const nextIds = new Set(clearedCompletedTripIds);
    schedules
      .filter((trip) => trip.status === 'completed')
      .forEach((trip) => nextIds.add(trip.id));

    try {
      localStorage.setItem(clearedCompletedTripStorageKey, JSON.stringify([...nextIds]));
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      setClearedCompletedTripState((current) => ({
        ...current,
        error: `Could not clear all completed trips: ${message}`
      }));
      return;
    }
    setClearedCompletedTripState({ ids: nextIds, error: '' });
  };
  const renderCompletedTrip = (trip) => (
    <li
      className="live-trip-route-item live-trip-route-item-completed"
      key={trip.id}
      style={{ '--live-route-color': '#16a34a' }}
    >
      <span className="live-trip-route-swatch" aria-hidden="true" />
      <div className="live-trip-route-copy">
        <strong>{trip.routeLabel}</strong>
        <small>{trip.driverName} · {trip.vehicleLabel}</small>
        <span>Completed · returned to station</span>
        <button
          type="button"
          className="live-trip-clear-button"
          aria-label={`Clear completed trip ${trip.routeLabel} from live tracking`}
          onClick={() => handleClearCompletedTrip(trip.id)}
        >
          Clear
        </button>
      </div>
    </li>
  );

  useEffect(() => {
    if (!mapContainerRef.current || (!hasTrips && !showMapWhenEmpty)) return undefined;
    setMapSizeReady(false);

    const map = L.map(mapContainerRef.current, {
      center: fallbackCenter,
      zoom: 11,
      scrollWheelZoom: false,
      zoomControl: false
    });
    L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}', {
      maxZoom: 20,
      attribution: 'Tiles &copy; Esri — Sources: Esri, HERE, Garmin, USGS, Intermap, INCREMENT P, NRCan, Esri Japan, METI, Esri China (Hong Kong), Esri Korea, Esri (Thailand), NGCC, &copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors, and the GIS User Community'
    }).addTo(map);
    L.control.zoom({ position: 'topright' }).addTo(map);
    L.control.scale({ position: 'bottomleft', imperial: false }).addTo(map);
    mapRef.current = map;

    const updateMapSize = () => {
      map.invalidateSize({ pan: false });
      const size = map.getSize();
      setMapSizeReady(size.x > 0 && size.y > 0);
    };
    const observer = typeof ResizeObserver === 'undefined'
      ? null
      : new ResizeObserver(updateMapSize);
    observer?.observe(mapContainerRef.current);
    updateMapSize();

    return () => {
      observer?.disconnect();
      markerAnimationRef.current.forEach((animationId) => cancelAnimationFrame(animationId));
      markerAnimationRef.current.clear();
      markerRef.current.clear();
      plannedRouteCacheRef.current.clear();
      reroutedRouteCacheRef.current.clear();
      map.remove();
      mapRef.current = null;
      layerRef.current = null;
    };
  }, [hasTrips, showMapWhenEmpty]);

  useEffect(() => {
    if (!routeTrips.length) {
      setRouteResults([]);
      setRoutesLoading(false);
      return undefined;
    }

    const controller = new AbortController();
    setRoutesLoading(true);

    const resolveCoordinates = async (value) => {
      const directCoordinates = parseCoordinates(value);
      if (directCoordinates) return directCoordinates;

      const query = String(value || '').trim();
      if (query.length < 3) return null;
      const cacheKey = query.toLowerCase();
      const cache = geocodeCacheRef.current;
      if (cache.has(cacheKey)) return cache.get(cacheKey);

      const coordinates = await searchLocation(query, controller.signal);
      if (coordinates && !controller.signal.aborted) cache.set(cacheKey, coordinates);
      return coordinates;
    };

    const resolveTripRoute = async (trip) => {
      let startCoordinates = null;
      let destinationCoordinates = parseCoordinates(trip.destination);

      try {
        if (!startCoordinates) startCoordinates = await resolveCoordinates(trip.origin);
        if (!destinationCoordinates) destinationCoordinates = await resolveCoordinates(trip.destination);
      } catch (error) {
        if (error.name === 'AbortError') throw error;
        return {
          tripId: trip.id,
          color: trip.color,
          startCoordinates,
          destinationCoordinates,
          routeCoordinates: startCoordinates && destinationCoordinates
            ? [startCoordinates, destinationCoordinates]
            : [],
          isDirect: true,
          message: `Location lookup failed: ${error.message}`
        };
      }

      if (!startCoordinates || !destinationCoordinates) {
        return {
          tripId: trip.id,
          color: trip.color,
          startCoordinates,
          destinationCoordinates,
          routeCoordinates: [],
          isDirect: false,
          message: 'Could not locate both route endpoints.'
        };
      }

      let routeFailureMessage = '';
      try {
        const plannedRouteKey = `${startCoordinates.join(',')}|${destinationCoordinates.join(',')}`;
        let drivingRoute = plannedRouteCacheRef.current.get(plannedRouteKey);
        if (!drivingRoute) {
          drivingRoute = await getDrivingRoute(
            startCoordinates,
            destinationCoordinates,
            controller.signal
          );
          if (drivingRoute) plannedRouteCacheRef.current.set(plannedRouteKey, drivingRoute);
        }
        if (drivingRoute) {
          const recordedAt = trip.recordedAt ? new Date(trip.recordedAt).getTime() : 0;
          const locationIsRecent = recordedAt
            && Date.now() - recordedAt <= 15 * 60 * 1000;
          const currentLocation = locationIsRecent ? trip.driverLocation : null;
          const deviationDistance = getDistanceFromRouteMeters(
            currentLocation,
            drivingRoute
          );
          const shouldReroute = deviationDistance !== null
            && deviationDistance > 300;

          if (shouldReroute) {
            try {
              const rerouteKey = `${trip.id}|${currentLocation[0].toFixed(4)},${currentLocation[1].toFixed(4)}|${destinationCoordinates.join(',')}`;
              let reroutedCoordinates = reroutedRouteCacheRef.current.get(rerouteKey);
              if (!reroutedCoordinates) {
                reroutedCoordinates = await getDrivingRoute(
                  currentLocation,
                  destinationCoordinates,
                  controller.signal
                );
                if (reroutedCoordinates) {
                  reroutedRouteCacheRef.current.set(rerouteKey, reroutedCoordinates);
                  if (reroutedRouteCacheRef.current.size > 30) {
                    reroutedRouteCacheRef.current.delete(reroutedRouteCacheRef.current.keys().next().value);
                  }
                }
              }
              if (reroutedCoordinates) {
                return {
                  tripId: trip.id,
                  color: trip.color,
                  startCoordinates: currentLocation,
                  destinationCoordinates,
                  routeCoordinates: reroutedCoordinates,
                  isDirect: false,
                  rerouted: true,
                  deviationDistance: Math.round(deviationDistance),
                  message: `Route recalculated — vehicle is ${Math.round(deviationDistance)} m off the planned route.`
                };
              }
            } catch (error) {
              if (error.name === 'AbortError') throw error;
              routeFailureMessage = error.message;
            }
          }

          return {
            tripId: trip.id,
            color: trip.color,
            startCoordinates: currentLocation || startCoordinates,
            destinationCoordinates,
            routeCoordinates: drivingRoute,
            isDirect: false,
            rerouted: false,
            message: deviationDistance !== null
              ? `Showing the planned route · ${Math.round(deviationDistance)} m from route.`
              : 'Showing the planned route.'
          };
        }
      } catch (error) {
        if (error.name === 'AbortError') throw error;
        routeFailureMessage = error.message;
      }

      return {
        tripId: trip.id,
        color: trip.color,
        startCoordinates,
        destinationCoordinates,
        routeCoordinates: [startCoordinates, destinationCoordinates],
        isDirect: true,
        message: routeFailureMessage
          ? `Road route lookup failed: ${routeFailureMessage}. Showing a direct line.`
          : 'No road route found; showing a direct line.'
      };
    };

    Promise.all(routeTrips.map(resolveTripRoute))
      .then((results) => {
        if (controller.signal.aborted) return;
        setRouteResults(results);
        setRoutesLoading(false);
      })
      .catch((error) => {
        if (error.name === 'AbortError' || controller.signal.aborted) return;
        setRouteResults(routeTrips.map((trip) => ({
          tripId: trip.id,
          color: trip.color,
          startCoordinates: parseCoordinates(trip.origin),
          destinationCoordinates: parseCoordinates(trip.destination),
          routeCoordinates: [],
          isDirect: false,
          message: `Could not load route: ${error.message}`
        })));
        setRoutesLoading(false);
      });

    return () => controller.abort();
  }, [routeTrips]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapSizeReady) return;
    const mapSize = map.getSize();
    if (!mapSize.x || !mapSize.y) return;

    layerRef.current?.remove();
    const layer = L.featureGroup().addTo(map);
    const bounds = [];
    const focusedBounds = [];
    const hasVisibleSelection = visibleTrips.some((trip) => trip.id === selectedTripId);

    routeResults.forEach((result) => {
      const trip = visibleTrips.find((item) => item.id === result.tripId);
      if (!trip) return;
      const isFocused = !hasVisibleSelection || trip.id === selectedTripId;
      if (hasVisibleSelection && !isFocused) return;

      if (result.routeCoordinates.length > 1) {
        L.polyline(result.routeCoordinates, {
          color: '#ffffff',
          weight: isFocused ? 9 : 6,
          opacity: isFocused ? 0.92 : 0.22,
          lineCap: 'round',
          lineJoin: 'round',
          dashArray: result.isDirect ? '10 10' : undefined
        }).addTo(layer);
        L.polyline(result.routeCoordinates, {
          color: result.color,
          weight: isFocused ? 4 : 3,
          opacity: isFocused ? 0.98 : 0.24,
          lineCap: 'round',
          lineJoin: 'round',
          dashArray: result.isDirect ? '10 10' : undefined
        }).addTo(layer);
        bounds.push(...result.routeCoordinates);
        if (isFocused) focusedBounds.push(...result.routeCoordinates);
      }

      const currentPosition = trip.driverLocation || result.startCoordinates;
      if (currentPosition) {
        let currentMarker = markerRef.current.get(trip.id);
        const markerClassName = trip.isMaintenance
          ? 'live-map-maintenance-icon'
          : trip.driverLocation
            ? 'live-map-driver-icon'
            : 'live-map-origin-icon';
        if (currentMarker) {
          currentMarker.setIcon(createMapMarkerIcon(markerClassName));
          currentMarker.setPopupContent(createPopup(trip, trip.driverLocation ? 'Latest driver position' : 'Route origin'));
          currentMarker.addTo(layer);
          animateMarkerTo(trip.id, currentMarker, currentPosition, 450);
        } else {
          currentMarker = L.marker(currentPosition, {
            icon: createMapMarkerIcon(markerClassName),
            riseOnHover: true
          })
            .bindPopup(createPopup(trip, trip.driverLocation ? 'Latest driver position' : 'Route origin'))
            .addTo(layer);
          markerRef.current.set(trip.id, currentMarker);
        }
        currentMarker.setOpacity(isFocused ? 1 : 0.35);
        currentMarker.getElement()?.style.setProperty('--live-route-color', result.color);
        bounds.push(currentPosition);
        if (isFocused) focusedBounds.push(currentPosition);
      }

      if (result.destinationCoordinates) {
        const destinationMarker = L.marker(result.destinationCoordinates, {
          icon: createMapMarkerIcon('live-map-destination-icon'),
          riseOnHover: true
        })
          .bindPopup(createPopup(trip, 'Route destination'))
          .addTo(layer);
        destinationMarker.setOpacity(isFocused ? 1 : 0.35);
        destinationMarker.getElement()?.style.setProperty('--live-route-color', result.color);
        bounds.push(result.destinationCoordinates);
        if (isFocused) focusedBounds.push(result.destinationCoordinates);
      }
    });

    layerRef.current = layer;
    const viewBounds = hasVisibleSelection ? focusedBounds : bounds;
    const visibleBoundsKey = visibleTrips.map((trip) => trip.id).sort().join('|');
    if (viewBounds.length > 1) {
      if (hasVisibleSelection) {
        const selectedTrip = visibleTrips.find((trip) => trip.id === selectedTripId);
        if (selectedTrip?.driverLocation) {
          map.panTo(selectedTrip.driverLocation, { animate: true, duration: 0.55 });
        } else {
          map.flyToBounds(L.latLngBounds(viewBounds).pad(0.25), {
            maxZoom: 14,
            duration: 0.65
          });
        }
      } else {
        if (initialBoundsKeyRef.current !== visibleBoundsKey) {
          initialBoundsKeyRef.current = visibleBoundsKey;
          map.fitBounds(L.latLngBounds(bounds).pad(0.15), { maxZoom: 13 });
        }
      }
    } else if (viewBounds.length === 1) {
      if (initialBoundsKeyRef.current !== visibleBoundsKey) {
        initialBoundsKeyRef.current = visibleBoundsKey;
        map.setView(viewBounds[0], hasVisibleSelection ? 14 : 13);
      }
    } else if (!visibleTrips.length) {
      map.setView(fallbackCenter, 11);
    }
  }, [mapSizeReady, routeResults, selectedTripId, visibleTrips]);

  const searchControls = (
    <>
      <div className="live-trip-search-row">
        <div className="live-trip-search">
          <Search size={18} aria-hidden="true" />
          <input
            type="search"
            value={searchQuery}
            onChange={(event) => setSearchQuery(event.target.value)}
            placeholder="Search by driver name or plate number"
            aria-label="Search active trips by driver name or vehicle plate"
          />
          {searchQuery && (
            <button type="button" onClick={() => setSearchQuery('')}>
              Clear
            </button>
          )}
        </div>
        <div className="live-trip-clear-actions">
          <span className="live-trip-search-count" aria-live="polite">
            {visibleTrips.length} of {trips.length} active trips shown
            {completedTrips.length
              ? ` · ${visibleCompletedTrips.length} of ${completedTrips.length} completed awaiting clear`
              : ''}
          </span>
          {showCompletedTripClear && completedTrips.length > 0 && (
            <button
              type="button"
              className="live-trip-clear-all-button"
              onClick={handleClearAllCompletedTrips}
            >
              Clear all completed
            </button>
          )}
        </div>
      </div>
      {showCompletedTripClear && clearError && (
        <p className="live-trip-clear-error" role="alert">{clearError}</p>
      )}
    </>
  );

  if (!trips.length) {
    return (
      <>
        {searchControls}
        {showMapWhenEmpty ? (
          <div className="live-trips-layout live-trips-empty-layout">
            <div
              ref={mapContainerRef}
              className="booking-map-canvas live-trips-map-canvas"
              role="application"
              aria-label="Map showing the live tracking area."
            />
            <div className="live-monitor-empty" role="status">
              <strong>No trips are in progress</strong>
              <span>Active trips will appear here together when Drivers start them.</span>
            </div>
          </div>
        ) : (
          <div className="live-monitor-empty">
            <strong>No trips are in progress</strong>
            <span>Active trips will appear here together when Drivers start them.</span>
          </div>
        )}
        {visibleCompletedTrips.length > 0 && (
          <ol className="live-trip-route-list live-trip-completed-list" aria-label="Completed trips awaiting clearance">
            {visibleCompletedTrips.map(renderCompletedTrip)}
          </ol>
        )}
      </>
    );
  }

  const routeResultsByTripId = new Map(routeResults.map((result) => [result.tripId, result]));

  return (
    <>
      {searchControls}
      <div className="live-trips-layout">
        <div
          ref={mapContainerRef}
          className="booking-map-canvas live-trips-map-canvas"
          role="application"
          aria-label="Map showing all active trips with color-coded routes and destinations."
        />
        <ol className="live-trip-route-list" aria-label="Active trips and completed trips awaiting clearance">
          {visibleTrips.length ? visibleTrips.map((trip) => {
            const routeResult = routeResultsByTripId.get(trip.id);
            const isSelected = selectedTripId === trip.id;
            const selectTrip = () => setSelectedTripId((currentTripId) => (
              currentTripId === trip.id ? null : trip.id
            ));
            return (
              <li
                className={`live-trip-route-item${isSelected ? ' is-selected' : ''}${trip.isMaintenance ? ' live-trip-route-item-maintenance' : ''}`}
                key={trip.id}
                style={{ '--live-route-color': trip.color }}
                role="button"
                tabIndex={0}
                aria-pressed={isSelected}
                aria-label={`${trip.routeLabel}, ${trip.driverName}, ${trip.vehicleLabel}. ${isSelected ? 'Show all trips on the map' : 'Focus this trip on the map'}`}
                onClick={selectTrip}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault();
                    selectTrip();
                  }
                }}
              >
                <span className="live-trip-route-swatch" aria-hidden="true" />
                <div className="live-trip-route-copy">
                  <strong>{trip.routeLabel}</strong>
                  <small>{trip.driverName} · {trip.vehicleLabel}</small>
                  <span>{trip.statusLabel}</span>
                  {trip.isMaintenance && (
                    <small className="live-trip-maintenance-warning">
                      CAUTION — Under maintenance: {trip.maintenanceReason || 'Vehicle issue'}
                    </small>
                  )}
                  <small>{formatLocationTime(trip.recordedAt)}</small>
                  <small
                    className={routeResult?.rerouted ? 'live-trip-route-rerouted' : ''}
                    aria-live="polite"
                  >
                    {routeResult?.message || (routesLoading ? 'Loading route…' : 'Route unavailable.')}
                  </small>
                </div>
              </li>
            );
          }) : (
            <li className="live-monitor-empty live-trip-search-empty" role="status">
              No active trips match “{searchQuery}”. Search by driver name or plate number.
            </li>
          )}
          {visibleCompletedTrips.map(renderCompletedTrip)}
        </ol>
      </div>
    </>
  );
}

export default LiveTripsMap;
