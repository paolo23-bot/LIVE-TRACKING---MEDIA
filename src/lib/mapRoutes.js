export const fallbackCenter = [14.5995, 120.9842];

export const parseCoordinates = (location) => {
  const match = String(location || '').match(/^\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*$/);
  if (!match) return null;

  const latitude = Number(match[1]);
  const longitude = Number(match[2]);
  if (
    !Number.isFinite(latitude)
    || !Number.isFinite(longitude)
    || latitude < -90
    || latitude > 90
    || longitude < -180
    || longitude > 180
  ) return null;

  return [latitude, longitude];
};

const parseFeatureCoordinates = (feature) => {
  const coordinates = feature?.geometry?.coordinates;
  if (!Array.isArray(coordinates) || coordinates.length < 2) return null;

  const [longitude, latitude] = coordinates;
  if (
    !Number.isFinite(latitude)
    || !Number.isFinite(longitude)
    || latitude < -90
    || latitude > 90
    || longitude < -180
    || longitude > 180
  ) return null;

  return [latitude, longitude];
};

export const searchLocation = async (query, signal) => {
  const url = new URL('https://photon.komoot.io/api/');
  url.searchParams.set('q', query);
  url.searchParams.set('limit', '1');
  url.searchParams.set('lat', String(fallbackCenter[0]));
  url.searchParams.set('lon', String(fallbackCenter[1]));

  const response = await fetch(url, { signal });
  if (!response.ok) {
    throw new Error(`Destination lookup failed with status ${response.status}.`);
  }

  const result = await response.json();
  return parseFeatureCoordinates(result.features?.[0]);
};

export const getDrivingRoute = async (start, end, signal) => {
  const coordinates = `${start[1]},${start[0]};${end[1]},${end[0]}`;
  const url = new URL(`https://router.project-osrm.org/route/v1/driving/${coordinates}`);
  url.searchParams.set('overview', 'full');
  url.searchParams.set('geometries', 'geojson');
  url.searchParams.set('steps', 'false');

  const response = await fetch(url, { signal });
  if (!response.ok) {
    throw new Error(`Route lookup failed with status ${response.status}.`);
  }

  const result = await response.json();
  const routeCoordinates = result.routes?.[0]?.geometry?.coordinates;
  if (result.code !== 'Ok' || !Array.isArray(routeCoordinates) || routeCoordinates.length < 2) {
    return null;
  }
  if (!routeCoordinates.every((point) => (
    Array.isArray(point)
    && point.length >= 2
    && Number.isFinite(point[0])
    && Number.isFinite(point[1])
    && point[0] >= -180
    && point[0] <= 180
    && point[1] >= -90
    && point[1] <= 90
  ))) {
    throw new Error('The routing service returned invalid route coordinates.');
  }

  return routeCoordinates.map(([longitude, latitude]) => [latitude, longitude]);
};
