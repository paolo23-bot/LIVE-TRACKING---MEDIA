import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import {
  fallbackCenter,
  getDrivingRoute,
  parseCoordinates,
  searchLocation
} from '../lib/mapRoutes';

function BookingMapPicker({
  pickupLocation,
  destinationLocation,
  driverLocation = null,
  onSelectDestination,
  readOnly = false
}) {
  const mapContainerRef = useRef(null);
  const mapRef = useRef(null);
  const markerLayerRef = useRef(null);
  const onSelectDestinationRef = useRef(onSelectDestination);
  const [geocodedPickup, setGeocodedPickup] = useState(null);
  const [geocodedDestination, setGeocodedDestination] = useState(null);
  const [pickupLookupMessage, setPickupLookupMessage] = useState('');
  const [destinationLookupMessage, setDestinationLookupMessage] = useState('');
  const [routeCoordinates, setRouteCoordinates] = useState(null);
  const [routeMessage, setRouteMessage] = useState('');

  useEffect(() => {
    onSelectDestinationRef.current = onSelectDestination;
  }, [onSelectDestination]);

  useEffect(() => {
    const pickupText = String(pickupLocation || '').trim();
    const directCoordinates = parseCoordinates(pickupText);
    if (directCoordinates) {
      setGeocodedPickup({ query: pickupText, coordinates: directCoordinates });
      setPickupLookupMessage('Pickup coordinates shown on the map.');
      return undefined;
    }

    setGeocodedPickup(null);
    if (!pickupText) {
      setPickupLookupMessage('');
      return undefined;
    }
    if (pickupText.length < 3) {
      setPickupLookupMessage('Type at least 3 characters to find the pickup place.');
      return undefined;
    }

    const controller = new AbortController();
    setPickupLookupMessage('Searching for pickup place…');
    const timeoutId = setTimeout(async () => {
      try {
        const coordinates = await searchLocation(pickupText, controller.signal);
        if (controller.signal.aborted) return;
        if (!coordinates) {
          setPickupLookupMessage('No matching pickup place found. Refine the name or address.');
          return;
        }

        setGeocodedPickup({ query: pickupText, coordinates });
        setPickupLookupMessage('Pickup shown on the map.');
      } catch (error) {
        if (error.name === 'AbortError') return;
        setPickupLookupMessage('Could not look up the pickup place. Try a different name or address.');
      }
    }, 650);

    return () => {
      clearTimeout(timeoutId);
      controller.abort();
    };
  }, [pickupLocation]);

  useEffect(() => {
    const destinationText = String(destinationLocation || '').trim();
    const directCoordinates = parseCoordinates(destinationText);
    if (directCoordinates) {
      setGeocodedDestination({ query: destinationText, coordinates: directCoordinates });
      setDestinationLookupMessage('Destination coordinates shown on the map.');
      return undefined;
    }

    setGeocodedDestination(null);
    if (!destinationText) {
      setDestinationLookupMessage('');
      return undefined;
    }
    if (destinationText.length < 3) {
      setDestinationLookupMessage('Type at least 3 characters to find a place.');
      return undefined;
    }

    const controller = new AbortController();
    setDestinationLookupMessage('Searching for destination…');
    const timeoutId = setTimeout(async () => {
      try {
        const coordinates = await searchLocation(destinationText, controller.signal);
        if (controller.signal.aborted) return;
        if (!coordinates) {
          setDestinationLookupMessage('No matching place found. Refine the name or enter coordinates.');
          return;
        }

        setGeocodedDestination({ query: destinationText, coordinates });
        setDestinationLookupMessage('Destination shown on the map.');
      } catch (error) {
        if (error.name === 'AbortError') return;
        setDestinationLookupMessage('Could not look up the destination. Try again or enter coordinates.');
      }
    }, 650);

    return () => {
      clearTimeout(timeoutId);
      controller.abort();
    };
  }, [destinationLocation]);

  useEffect(() => {
    const pickupText = String(pickupLocation || '').trim();
    const destinationText = String(destinationLocation || '').trim();
    const pickupCoordinates = parseCoordinates(pickupText)
      || (geocodedPickup?.query === pickupText ? geocodedPickup.coordinates : null);
    const destinationCoordinates = parseCoordinates(destinationText)
      || (geocodedDestination?.query === destinationText ? geocodedDestination.coordinates : null);

    setRouteCoordinates(null);
    if (!pickupCoordinates || !destinationCoordinates) {
      setRouteMessage('');
      return undefined;
    }

    const controller = new AbortController();
    setRouteMessage('Finding a driving route…');
    const timeoutId = setTimeout(async () => {
      try {
        const coordinates = await getDrivingRoute(
          pickupCoordinates,
          destinationCoordinates,
          controller.signal
        );
        if (controller.signal.aborted) return;
        if (!coordinates) {
          setRouteMessage('No driving route found. The locations are shown without a route.');
          return;
        }

        setRouteCoordinates(coordinates);
        setRouteMessage('Driving route shown on the map.');
      } catch (error) {
        if (error.name === 'AbortError') return;
        setRouteMessage('Could not load a driving route. The locations are shown without a route.');
      }
    }, 250);

    return () => {
      clearTimeout(timeoutId);
      controller.abort();
    };
  }, [pickupLocation, destinationLocation, geocodedPickup, geocodedDestination]);

  useEffect(() => {
    const pickupText = String(pickupLocation || '').trim();
    const pickupCoordinates = parseCoordinates(pickupText)
      || (geocodedPickup?.query === pickupText ? geocodedPickup.coordinates : null);
    const destinationCoordinates = parseCoordinates(destinationLocation);
    const center = pickupCoordinates || destinationCoordinates || fallbackCenter;
    const map = L.map(mapContainerRef.current, {
      center,
      zoom: pickupCoordinates || destinationCoordinates ? 13 : 11,
      scrollWheelZoom: false
    });

    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
    }).addTo(map);
    if (!readOnly) {
      map.on('click', (event) => {
        onSelectDestinationRef.current({
          latitude: event.latlng.lat,
          longitude: event.latlng.lng
        });
      });
    }

    mapRef.current = map;
    return () => {
      map.remove();
      mapRef.current = null;
      markerLayerRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    const container = mapContainerRef.current;
    if (!map || !container || typeof ResizeObserver === 'undefined') return undefined;

    const observer = new ResizeObserver(() => map.invalidateSize({ pan: false }));
    observer.observe(container);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    markerLayerRef.current?.remove();
    const markerLayer = L.featureGroup().addTo(map);
    const points = [];
    const pickupText = String(pickupLocation || '').trim();
    const pickupCoordinates = parseCoordinates(pickupText)
      || (geocodedPickup?.query === pickupText ? geocodedPickup.coordinates : null);
    const destinationText = String(destinationLocation || '').trim();
    const destinationCoordinates = parseCoordinates(destinationText)
      || (geocodedDestination?.query === destinationText ? geocodedDestination.coordinates : null);
    const driverCoordinates = Number.isFinite(driverLocation?.latitude)
      && Number.isFinite(driverLocation?.longitude)
      ? [driverLocation.latitude, driverLocation.longitude]
      : null;

    if (routeCoordinates?.length > 1) {
      L.polyline(routeCoordinates, {
        color: '#2563eb',
        weight: 5,
        opacity: 0.9
      }).addTo(markerLayer);
    }

    if (pickupCoordinates) {
      L.circleMarker(pickupCoordinates, {
        radius: 8,
        color: '#082f49',
        weight: 2,
        fillColor: '#38bdf8',
        fillOpacity: 1,
        bubblingMouseEvents: false
      }).bindPopup('Pickup location').addTo(markerLayer);
      points.push(pickupCoordinates);
    }

    if (destinationCoordinates) {
      L.circleMarker(destinationCoordinates, {
        radius: 8,
        color: '#450a0a',
        weight: 2,
        fillColor: '#f87171',
        fillOpacity: 1,
        bubblingMouseEvents: false
      }).bindPopup('Destination').addTo(markerLayer);
      points.push(destinationCoordinates);
    }

    if (driverCoordinates) {
      L.circleMarker(driverCoordinates, {
        radius: 9,
        color: '#064e3b',
        weight: 3,
        fillColor: '#34d399',
        fillOpacity: 1,
        bubblingMouseEvents: false
      }).bindPopup('Driver last reported location').addTo(markerLayer);
      points.push(driverCoordinates);
    }

    markerLayerRef.current = markerLayer;
    if (points.length > 1) {
      map.fitBounds(markerLayer.getBounds().pad(0.35), { maxZoom: 15 });
    } else if (points.length === 1) {
      map.setView(points[0], 14);
    }
  }, [
    pickupLocation,
    destinationLocation,
    geocodedPickup,
    geocodedDestination,
    routeCoordinates,
    driverLocation?.latitude,
    driverLocation?.longitude
  ]);

  return (
    <>
      <div
        ref={mapContainerRef}
        className="booking-map-canvas"
        role="application"
        aria-label={readOnly
          ? driverLocation
            ? 'Map showing the trip route and latest Driver location.'
            : 'Map showing the pickup location and destination.'
          : 'Interactive map. Click or tap to mark the destination.'}
      />
      {pickupLookupMessage && (
        <p className="booking-map-status" role="status" aria-live="polite">{pickupLookupMessage}</p>
      )}
      {destinationLookupMessage && (
        <p className="booking-map-status" role="status" aria-live="polite">{destinationLookupMessage}</p>
      )}
      {routeMessage && (
        <p className="booking-map-status" role="status" aria-live="polite">{routeMessage}</p>
      )}
    </>
  );
}

export default BookingMapPicker;
