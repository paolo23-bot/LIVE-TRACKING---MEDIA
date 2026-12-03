import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, LazyMotion, domAnimation, m, useReducedMotion } from 'framer-motion';
import {
  Bell,
  Camera,
  CalendarDays,
  CarFront,
  ChevronDown,
  ChartNoAxesColumnIncreasing,
  Check,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  Clock3,
  Download,
  Eye,
  EyeOff,
  ExternalLink,
  FileText,
  Filter,
  History,
  List,
  LockKeyhole,
  LogIn,
  LogOut,
  Menu,
  Maximize2,
  MapPin,
  MapPinned,
  Minimize2,
  Monitor,
  Moon,
  Phone,
  Search,
  Settings,
  Shield,
  ShieldCheck,
  Sun,
  Wrench,
  UserRound,
  UsersRound,
  X
} from 'lucide-react';
import { supabase } from './lib/supabase';
import backgroundPhoto from '../image/background.png';
import userLoginBackground from '../image/Designer (8).png';
import driverBackdrop from '../image/Philippine Skyline Broadcast Backdrop.png';
import driverVehicle from '../image/PTV Satellite Broadcast Vehicle.png';
import ptvLogo from '../image/62903ca3-1a4b-484a-977a-79ab3ed999b7.jpg';

const BookingMapPicker = lazy(() => import('./components/BookingMapPicker'));
const LiveTripsMap = lazy(() => import('./components/LiveTripsMap'));

const MobileNavToggle = ({ isOpen, onClick, controls, className = '' }) => (
  <button
    type="button"
    className={`mobile-nav-toggle${className ? ` ${className}` : ''}`}
    aria-label={isOpen ? 'Close navigation menu' : 'Open navigation menu'}
    aria-expanded={isOpen}
    aria-controls={controls}
    onClick={onClick}
  >
    {isOpen ? <X size={21} aria-hidden="true" /> : <Menu size={21} aria-hidden="true" />}
  </button>
);

const rememberedUsernameKey = 'live-track-remembered-username';
const adminThemeStorageKey = 'live-track-admin-theme';
const personalLeaveEvidenceBucket = 'personal-leave-evidence';
const adminNavSeenCountsStorageKey = 'live-track-admin-nav-seen-counts';
const adminSeenTicketRequestsStorageKey = 'live-track-admin-seen-ticket-requests';
const namedPhoneNumbersStorageKey = 'live-track-named-phone-numbers';
const adminPageByHash = {
  overview: 'overview',
  schedules: 'schedules',
  approvals: 'schedules',
  'live-monitor': 'live-monitor',
  'live-alerts': 'live-monitor',
  vehicles: 'vehicles',
  'vehicle-status': 'vehicles',
  drivers: 'accounts',
  accounts: 'accounts',
  'leave-requests': 'leave-requests',
  reports: 'reports'
};
const adminSupportContacts = [
  {
    name: 'Adrian paolo sabio',
    phone: '09682070039',
    facebook: 'https://www.facebook.com/adrian.paolo.sabio.2024'
  },
  {
    name: 'Reiden Gopuz',
    phone: '09682758949',
    facebook: 'https://www.facebook.com/reiden.gapuz'
  },
  {
    name: 'John Paul Sabugo',
    phone: '09264490591',
    facebook: 'https://www.facebook.com/johnpaul.villasabugo'
  },
  {
    name: 'Kyle Mendoza',
    phone: '09691567839',
    facebook: 'https://www.facebook.com/kylejanmar'
  },
  {
    name: 'Niel John Llabres',
    phone: '09773183168',
    facebook: 'https://www.facebook.com/nieljohn.llabres.1'
  },
  {
    name: 'Aldrich Alejandro',
    phone: '09210734127',
    facebook: 'https://www.facebook.com/aldrich.alejandro.96'
  }
];
const userPageIds = new Set([
  'overview',
  'tickets',
  'monitoring',
  'request-overview',
  'tracking-map',
  'notifications'
]);
const activeDriverAssignmentStatuses = new Set(['outbound', 'at_destination', 'returning']);
const assignedVehicleScheduleStatuses = new Set([
  'scheduled',
  ...activeDriverAssignmentStatuses
]);
const getActiveVehicleIds = (schedules) => new Set(
  schedules
    .filter((trip) => activeDriverAssignmentStatuses.has(trip.status))
    .map((trip) => trip.vehicle_id)
    .filter(Boolean)
);
const isVehicleAvailableForAssignment = (vehicle, activeVehicleIds) => (
  ['available', 'scheduled'].includes(vehicle.status)
  && !activeVehicleIds.has(vehicle.id)
);
const getAvailableVehiclesForDate = (vehicles, schedules, scheduledDate) => {
  if (!scheduledDate) return [];

  const activeVehicleIds = getActiveVehicleIds(schedules);
  const assignedVehicleIds = new Set(schedules
    .filter((trip) => (
      trip.scheduled_date === scheduledDate
      && trip.vehicle_id
      && assignedVehicleScheduleStatuses.has(trip.status)
    ))
    .map((trip) => trip.vehicle_id));

  return vehicles.filter((vehicle) => (
    isVehicleAvailableForAssignment(vehicle, activeVehicleIds)
    && !assignedVehicleIds.has(vehicle.id)
  ));
};

const mergeVehicleLocation = (locations, location) => [
  location,
  ...locations.filter((item) => (
    item.id !== location.id
    && !(
      item.trip_schedule_id === location.trip_schedule_id
      && item.recorded_at === location.recorded_at
    )
  ))
]
  .sort((left, right) => new Date(right.recorded_at) - new Date(left.recorded_at))
  .slice(0, 200);

const emptyUserData = {
  profile: null,
  tickets: [],
  schedules: [],
  vehicles: [],
  drivers: [],
  profiles: [],
  leaveRequests: [],
  leaveRequestsError: '',
  locations: [],
  notifications: [],
  adminEmergencyContactNumber: null,
  adminEmergencyNamedContacts: [],
  adminEmergencyContactError: '',
  loading: true,
  error: '',
  authRequired: false
};

const loadAdminNavSeenCounts = () => {
  try {
    const savedCounts = localStorage.getItem(adminNavSeenCountsStorageKey);
    if (!savedCounts) return {};
    const parsedCounts = JSON.parse(savedCounts);
    if (!parsedCounts || typeof parsedCounts !== 'object' || Array.isArray(parsedCounts)) {
      throw new Error('Saved sidebar notification state is invalid.');
    }
    return parsedCounts;
  } catch (error) {
    console.error('Could not restore sidebar notification state.', error);
    return {};
  }
};

const loadAdminSeenTicketRequests = () => {
  try {
    const savedRequests = localStorage.getItem(adminSeenTicketRequestsStorageKey);
    if (!savedRequests) return {};

    const parsedRequests = JSON.parse(savedRequests);
    if (!parsedRequests || typeof parsedRequests !== 'object' || Array.isArray(parsedRequests)) {
      throw new Error('Saved ticket notification state is invalid.');
    }

    return Object.entries(parsedRequests).reduce((requests, [profileId, ticketIds]) => {
      requests[profileId] = Array.isArray(ticketIds)
        ? ticketIds.filter((ticketId) => typeof ticketId === 'string')
        : [];
      return requests;
    }, {});
  } catch (error) {
    console.error('Could not restore seen trip ticket requests.', error);
    return {};
  }
};

const loadNamedPhoneNumbers = () => {
  try {
    const saved = JSON.parse(localStorage.getItem(namedPhoneNumbersStorageKey) || '[]');
    return Array.isArray(saved)
      ? saved.filter((item) => (
        item
        && typeof item === 'object'
        && typeof item.name === 'string'
        && (/^\+63\d{10}$/.test(String(item.phoneNumber || '')) || /^9\d{9}$/.test(String(item.phoneNumber || '')))
      ))
      : [];
  } catch (error) {
    console.error('Could not restore named phone numbers.', error);
    return [];
  }
};

const emptyAccountDraft = {
  username: '',
  password: '',
  phoneNumber: '',
  role: 'admin',
  department: '',
  customDepartment: '',
  departmentManual: false,
  registrationRequestId: '',
  registrationFullName: '',
  registrationEmployeeId: ''
};

const emptyRegistrationDraft = {
  idPhoto: null,
  role: 'user'
};

const emptyRegistrationReviewDraft = {
  role: 'user',
  employeeId: '',
  fullName: '',
  phoneNumber: '',
  department: ''
};

const emptyAccountPasswordDraft = {
  password: '',
  confirmPassword: ''
};

const emptyAccountEditDraft = {
  loginIdentifier: '',
  fullName: '',
  role: 'user',
  phoneNumber: '',
  department: '',
  password: '',
  confirmPassword: ''
};

const userDepartments = [
  'Engineering',
  'Finance',
  'Provincial',
  'OGM',
  'COA',
  'Admin',
  'Legal',
  'PMO',
  'Public Affairs',
  'Sports',
  'Merchandising',
  'PPS',
  'Corplan',
  'DMIS',
  'news',
  'PTEA'
];

const isAllowedUserDepartment = (department) => (
  userDepartments.includes(department)
  || (typeof department === 'string' && /^[A-Z][A-Z0-9 &().'-]{1,49}$/.test(department))
);

const normalizeDepartmentName = (department) => String(department || '').trim().toUpperCase();

const emptyAdminProfileDraft = {
  fullName: '',
  phoneNumber: '',
  namedPhoneNumbers: []
};

const emptyAdminPasswordDraft = {
  currentPassword: '',
  newPassword: '',
  confirmPassword: ''
};

const getFunctionErrorMessage = async (error) => {
  let errorMessage = error.message;
  if (error.context instanceof Response) {
    const errorData = await error.context.clone().json().catch(() => null);
    if (typeof errorData?.error === 'string') errorMessage = errorData.error;
  }
  return errorMessage;
};

const invokeManagedAccountAction = async (body) => {
  if (!supabase) throw new Error('Supabase is not configured.');

  let result = await supabase.functions.invoke('manage-accounts', { body });
  if (result.error) {
    const errorMessage = await getFunctionErrorMessage(result.error);
    if (!errorMessage.toLowerCase().includes('session is invalid')) {
      throw new Error(errorMessage);
    }

    const { data: refreshedSession, error: refreshError } = await supabase.auth.refreshSession();
    if (refreshError || !refreshedSession.session) {
      throw new Error('Your session has expired. Sign in again to manage accounts.');
    }

    result = await supabase.functions.invoke('manage-accounts', { body });
    if (result.error) throw new Error(await getFunctionErrorMessage(result.error));
  }

  return result.data;
};

const normalizePhilippineMobileNumber = (value) => {
  let digits = String(value || '').replace(/\D/g, '');
  if (digits.startsWith('63')) {
    digits = digits.slice(2);
  } else if (digits.startsWith('0')) {
    digits = digits.slice(1);
  }
  return digits.slice(0, 10);
};

const parseNamedPhoneContacts = (value) => {
  let parsed = value;
  if (typeof parsed === 'string') {
    try {
      parsed = JSON.parse(parsed);
    } catch (error) {
      return [];
    }
  }
  if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
    parsed = parsed.data || parsed.result || parsed.value || parsed.contacts;
  }
  if (!Array.isArray(parsed)) return [];
  return parsed
    .filter((item) => item && typeof item === 'object')
    .map((item) => ({
      id: String(item.id || ''),
      name: String(item.name || 'Emergency contact'),
      phoneNumber: String(item.phoneNumber || item.phone_number || '')
    }))
    .filter((item) => item.phoneNumber);
};

const getField = (record, names) => {
  for (const name of names) {
    const value = record?.[name];
    if (value !== null && value !== undefined && value !== '') return value;
  }
  return null;
};

const matchesTicketReferenceSearch = (query, ...records) => {
  const normalizedQuery = String(query || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (!normalizedQuery) return false;

  return records.some((record) => (
    ['ticket_code', 'ticket_number', 'ticket_id', 'id'].some((field) => {
      const reference = String(record?.[field] || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
      return normalizedQuery.length === 4
        ? reference.endsWith(normalizedQuery)
        : reference.includes(normalizedQuery);
    })
  ));
};

const formatDate = (value) => {
  if (!value) return '—';
  const date = typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)
    ? new Date(`${value}T00:00:00`)
    : new Date(value);
  return Number.isNaN(date.getTime())
    ? String(value)
    : new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric', year: 'numeric' }).format(date);
};

const dateKeyToLocalDate = (value) => {
  const [year, month, day] = String(value).split('-').map(Number);
  return new Date(year, month - 1, day);
};

const localDateToDateKey = (date) => (
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
);

const formatTime = (value) => {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? String(value)
    : new Intl.DateTimeFormat('en', { hour: 'numeric', minute: '2-digit' }).format(date);
};

const formatTripLogTimestamp = (value) => (
  value ? `${formatDate(value)} · ${formatTime(value)}` : ''
);

const isValidPhoneNumber = (value) => {
  const phoneNumber = value.trim();
  const digitCount = phoneNumber.replace(/\D/g, '').length;
  return /^\+?[0-9][0-9(). -]*$/.test(phoneNumber)
    && digitCount >= 7
    && digitCount <= 15;
};

const passwordInputPattern = '(?=.*[A-Za-z])(?=.*[0-9])(?=.*[^A-Za-z0-9\\s]).{8,72}';
const isValidNewPassword = (password) => (
  password.length >= 8
  && password.length <= 72
  && /[A-Za-z]/.test(password)
  && /[0-9]/.test(password)
  && /[^A-Za-z0-9\s]/.test(password)
);

const getScheduleDateKey = (trip) => (
  String(trip.scheduled_date || trip.departure_at || '').slice(0, 10)
);

const escapeCsvCell = (value) => {
  const text = String(value ?? '');
  const safeText = /^\s*[=+\-@]/.test(text) ? `'${text}` : text;
  return `"${safeText.replaceAll('"', '""')}"`;
};

const formatTicketDepartureTime = (ticket) => (
  ticket?.travel_date && ticket?.requested_departure_time
    ? formatTime(`${ticket.travel_date}T${ticket.requested_departure_time}`)
    : null
);

function LiveClock({ compact = false }) {
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const intervalId = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(intervalId);
  }, []);

  const dateLabel = new Intl.DateTimeFormat('en-PH', compact ? {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    timeZone: 'Asia/Manila'
  } : {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'Asia/Manila'
  }).format(now);
  const timeLabel = new Intl.DateTimeFormat('en-PH', {
    hour: 'numeric',
    minute: '2-digit',
    second: '2-digit',
    timeZone: 'Asia/Manila'
  }).format(now);

  return compact ? (
    <div className="dashboard-live-clock is-compact" aria-label="Current time in Philippine Standard Time">
      <Clock3 size={16} aria-hidden="true" />
      <span>
        <time dateTime={now.toISOString()}>{timeLabel}</time>
        <small>{dateLabel}</small>
      </span>
    </div>
  ) : (
    <div className="dashboard-live-clock" aria-label="Current date and time in Philippine Standard Time">
      <small>{dateLabel}</small>
      <strong><time dateTime={now.toISOString()}>{timeLabel}</time></strong>
      <span>Philippine Standard Time</span>
    </div>
  );
}

function PasswordStrengthIndicator({ password }) {
  const requirements = [
    { label: 'At least 8 characters', met: password.length >= 8 },
    { label: 'At least one letter', met: /[A-Za-z]/.test(password) },
    { label: 'At least one number', met: /[0-9]/.test(password) },
    { label: 'At least one special character', met: /[^A-Za-z0-9\s]/.test(password) }
  ];
  const metCount = requirements.filter((requirement) => requirement.met).length;
  const strength = metCount === requirements.length ? 'strong' : metCount >= 2 ? 'fair' : 'weak';
  const strengthLabel = strength.charAt(0).toUpperCase() + strength.slice(1);

  return (
    <div className="password-strength" aria-live="polite">
      {password && (
        <p className={`password-strength-status is-${strength}`}>
          Password strength: <strong>{strengthLabel}</strong>
        </p>
      )}
      <ul className="password-strength-list" aria-label="Password requirements">
        {requirements.map((requirement) => (
          <li key={requirement.label} className={requirement.met ? 'is-met' : ''}>
            {requirement.label}
          </li>
        ))}
      </ul>
    </div>
  );
}

const toLocalDateTimeInput = (value) => {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  date.setMinutes(date.getMinutes() - date.getTimezoneOffset());
  return date.toISOString().slice(0, 16);
};

const getDefaultDepartureInput = (travelDate, requestedTime) => {
  const departureTime = /^\d{2}:\d{2}/.test(requestedTime || '')
    ? requestedTime.slice(0, 5)
    : '09:00';
  const requestedDate = travelDate ? new Date(`${travelDate}T${departureTime}:00`) : new Date();
  const minimumDate = new Date(Date.now() + 60 * 60 * 1000);
  return toLocalDateTimeInput(requestedDate > minimumDate ? requestedDate : minimumDate);
};

const getAvailableDriversForDate = (
  drivers,
  schedules,
  scheduledDate,
  excludedScheduleId = null,
  leaveRequests = []
) => {
  if (!scheduledDate) return [];

  const assignedDriverIds = new Set(schedules
    .filter((trip) => (
      trip.id !== excludedScheduleId
      && trip.driver_id
      && (
        activeDriverAssignmentStatuses.has(trip.status)
        || (
          trip.scheduled_date === scheduledDate
          && !['completed', 'cancelled'].includes(trip.status)
        )
      )
    ))
    .map((trip) => trip.driver_id));
  const leaveDriverIds = new Set(leaveRequests
    .filter((request) => (
      ['pending', 'approved'].includes(request.status)
      && request.start_date <= scheduledDate
      && request.end_date >= scheduledDate
    ))
    .map((request) => request.user_id));

  return drivers.filter((driver) => (
    !assignedDriverIds.has(driver.id)
    && !leaveDriverIds.has(driver.id)
  ));
};

const getRoute = (record) => {
  const route = getField(record, ['route', 'route_name', 'name']);
  if (route) return String(route);

  const origin = getField(record, ['origin', 'from', 'pickup_location', 'start_location']);
  const destination = getField(record, ['destination', 'to', 'dropoff_location', 'end_location']);
  return [origin, destination].filter(Boolean).join(' → ') || 'Route not set';
};

const getDriverAssignmentRoute = (trip) => {
  const origin = getField(trip, ['origin', 'from', 'pickup_location', 'start_location']);
  const destination = getField(trip, ['destination', 'to', 'dropoff_location', 'end_location']);
  if (!origin || !destination) return getRoute(trip);

  const formatLocation = (value) => {
    const parts = String(value).split(',').map((part) => part.trim()).filter(Boolean);
    const conciseParts = parts.length >= 4 ? [parts[0], parts[parts.length - 3]] : parts;
    return conciseParts
      .map((part) => part.replace(/(^|[\s-])[a-z]/g, (letter) => letter.toUpperCase()))
      .join(', ');
  };

  return `${formatLocation(origin)} → ${formatLocation(destination)}`;
};

const getTripStatusLabel = (status) => ({
  scheduled: 'Scheduled',
  outbound: 'En route to destination',
  at_destination: 'Arrived at destination',
  returning: 'Returning to pickup',
  completed: 'Completed',
  cancelled: 'Cancelled'
}[status] || String(status || '—').replaceAll('_', ' '));

const getGoogleMapsDirectionsUrl = (destination, origin) => {
  const url = new URL('https://www.google.com/maps/dir/');
  url.searchParams.set('api', '1');
  url.searchParams.set('destination', destination);
  if (origin) url.searchParams.set('origin', origin);
  url.searchParams.set('travelmode', 'driving');
  return url.toString();
};

const getStatusClass = (status) => {
  const value = String(status || '').toLowerCase();
  if (value.includes('complete') || value.includes('done')) return 'done';
  if (value.includes('confirm') || value.includes('active') || value.includes('progress')) return 'confirmed';
  return 'waiting';
};

const profilePhotoBucket = 'profile-photos';
const internalAuthDomain = 'accounts.live-track.invalid';

const getInternalAuthEmail = (username) => (
  `${username.trim().toLowerCase()}@${internalAuthDomain}`
);

const getPendingProfilePhotoKey = (email) => (
  `live-track-pending-profile-photo:${email.trim().toLowerCase()}`
);

const parseLocationCoordinates = (location) => {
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

  return { latitude, longitude };
};

const DRIVER_ARRIVAL_RADIUS_METERS = 100;

const getDistanceMeters = (first, second) => {
  const toRadians = (degrees) => (degrees * Math.PI) / 180;
  const latitudeDifference = toRadians(second.latitude - first.latitude);
  const longitudeDifference = toRadians(second.longitude - first.longitude);
  const firstLatitude = toRadians(first.latitude);
  const secondLatitude = toRadians(second.latitude);
  const haversine = Math.min(
    1,
    Math.sin(latitudeDifference / 2) ** 2
      + Math.cos(firstLatitude) * Math.cos(secondLatitude) * Math.sin(longitudeDifference / 2) ** 2
  );

  return 6371000 * 2 * Math.atan2(Math.sqrt(haversine), Math.sqrt(1 - haversine));
};

const findDestinationCoordinates = async (location, signal) => {
  const directCoordinates = parseLocationCoordinates(location);
  if (directCoordinates) return directCoordinates;

  const query = String(location || '').trim();
  if (!query) throw new Error('The trip has no destination to check for automatic arrival.');

  const url = new URL('https://photon.komoot.io/api/');
  url.searchParams.set('q', query);
  url.searchParams.set('limit', '1');
  url.searchParams.set('lat', '14.5995');
  url.searchParams.set('lon', '120.9842');

  const response = await fetch(url, { signal });
  if (!response.ok) {
    throw new Error(`Destination lookup failed with status ${response.status}.`);
  }

  const result = await response.json();
  const coordinates = result.features?.[0]?.geometry?.coordinates;
  if (!Array.isArray(coordinates) || coordinates.length < 2) {
    throw new Error('The destination could not be located. You can still mark arrival manually.');
  }

  const [longitude, latitude] = coordinates;
  if (
    !Number.isFinite(latitude)
    || !Number.isFinite(longitude)
    || latitude < -90
    || latitude > 90
    || longitude < -180
    || longitude > 180
  ) {
    throw new Error('The destination lookup returned invalid coordinates.');
  }

  return { latitude, longitude };
};

const reverseGeocodeLocation = async (latitude, longitude, signal) => {
  const url = new URL('https://photon.komoot.io/reverse/');
  url.searchParams.set('lat', String(latitude));
  url.searchParams.set('lon', String(longitude));
  url.searchParams.set('limit', '1');

  const response = await fetch(url, { signal });
  if (!response.ok) {
    throw new Error(`Location lookup failed with status ${response.status}.`);
  }

  const result = await response.json();
  const properties = result.features?.[0]?.properties;
  const street = [properties?.housenumber, properties?.street].filter(Boolean).join(' ');
  const parts = [properties?.name, street, properties?.district, properties?.city, properties?.state, properties?.country]
    .filter((part) => typeof part === 'string' && part.trim())
    .map((part) => part.trim());
  const uniqueParts = parts.filter((part, index) => (
    parts.findIndex((candidate) => candidate.toLowerCase() === part.toLowerCase()) === index
  ));
  if (!uniqueParts.length) {
    throw new Error('No place name was found for your current location.');
  }

  return uniqueParts.join(', ');
};

const uploadProfilePhoto = async (userId, dataUrl) => {
  if (!supabase) throw new Error('Supabase is not configured.');

  const response = await fetch(dataUrl);
  const photo = await response.blob();
  const { data, error } = await supabase.storage
    .from(profilePhotoBucket)
    .upload(`${userId}/profile-photo`, photo, {
      upsert: true,
      contentType: photo.type
    });
  if (error) throw new Error(`Could not upload profile photo: ${error.message}`);

  const { error: profileError } = await supabase
    .from('profiles')
    .update({ avatar_path: data.path })
    .eq('id', userId);
  if (profileError) throw new Error(`Could not save profile photo: ${profileError.message}`);

  return data.path;
};

function App() {
  const prefersReducedMotion = useReducedMotion();
  const authFeatureListVariants = {
    hidden: {},
    visible: {
      transition: { staggerChildren: prefersReducedMotion ? 0 : 0.08, delayChildren: prefersReducedMotion ? 0 : 0.16 }
    }
  };
  const authFeatureItemVariants = {
    hidden: { opacity: 0, y: prefersReducedMotion ? 0 : 8 },
    visible: { opacity: 1, y: 0, transition: { duration: prefersReducedMotion ? 0 : 0.28 } }
  };
  const [dbStatus, setDbStatus] = useState('Checking Supabase connection...');
  const [userData, setUserData] = useState(emptyUserData);
  const [refreshKey, setRefreshKey] = useState(0);
  const [guardTripFilter, setGuardTripFilter] = useState('all');
  const [guardHistoryDate, setGuardHistoryDate] = useState(() => localDateToDateKey(new Date()));
  const [guardTripSearchInput, setGuardTripSearchInput] = useState('');
  const [guardTripSearch, setGuardTripSearch] = useState('');
  const [authRole, setAuthRole] = useState('user');
  const [authMode, setAuthMode] = useState('welcome');
  const [registrationDraft, setRegistrationDraft] = useState(emptyRegistrationDraft);
  const [registrationPhotoPreviewUrl, setRegistrationPhotoPreviewUrl] = useState('');
  const [registrationBusy, setRegistrationBusy] = useState(false);
  const [registrationError, setRegistrationError] = useState('');
  const [registrationSubmitted, setRegistrationSubmitted] = useState(false);
  const [registrationReviewRequest, setRegistrationReviewRequest] = useState(null);
  const [registrationReviewDraft, setRegistrationReviewDraft] = useState(emptyRegistrationReviewDraft);
  const [registrationReviewError, setRegistrationReviewError] = useState('');
  const [registrationCameraOpen, setRegistrationCameraOpen] = useState(false);
  const [registrationCameraReady, setRegistrationCameraReady] = useState(false);
  const [registrationCameraError, setRegistrationCameraError] = useState('');
  const registrationCameraVideoRef = useRef(null);
  const registrationCameraStreamRef = useRef(null);
  const registrationFileInputRef = useRef(null);
  const [authEmail, setAuthEmail] = useState(() => localStorage.getItem(rememberedUsernameKey) || '');
  const [authPassword, setAuthPassword] = useState('');
  const [authPasswordVisible, setAuthPasswordVisible] = useState(false);
  const [rememberMe, setRememberMe] = useState(() => Boolean(localStorage.getItem(rememberedUsernameKey)));
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState('');
  const [isBookingOpen, setIsBookingOpen] = useState(false);
  const [editingTicket, setEditingTicket] = useState(null);
  const [bookingDraft, setBookingDraft] = useState({
    origin: '',
    destination: '',
    purpose: '',
    travelDate: '',
    departureTime: '',
    passengerCount: '1',
    passengerNames: ['']
  });
  const [bookingBusy, setBookingBusy] = useState(false);
  const [bookingError, setBookingError] = useState('');
  const [bookingMessage, setBookingMessage] = useState('');
  const [bookingLocationBusy, setBookingLocationBusy] = useState(false);
  const [bookingLocationError, setBookingLocationError] = useState('');
  const [bookingLocationMessage, setBookingLocationMessage] = useState('');
  const bookingLocationLookupRef = useRef(0);
  const [bookingMapVisible, setBookingMapVisible] = useState(false);
  const [notificationError, setNotificationError] = useState('');
  const [isAccountModalOpen, setIsAccountModalOpen] = useState(false);
  const [accountDraft, setAccountDraft] = useState(emptyAccountDraft);
  const [accountBusy, setAccountBusy] = useState(false);
  const [accountError, setAccountError] = useState('');
  const [accountListError, setAccountListError] = useState('');
  const [accountSuccess, setAccountSuccess] = useState('');
  const [accountCreatedNotice, setAccountCreatedNotice] = useState('');
  const [highlightedAccountId, setHighlightedAccountId] = useState(null);
  const [createdAccounts, setCreatedAccounts] = useState([]);
  const [registrationRequests, setRegistrationRequests] = useState([]);
  const [accountSearchQuery, setAccountSearchQuery] = useState('');
  const [accountRoleFilter, setAccountRoleFilter] = useState('all');
  const [passwordResetAccount, setPasswordResetAccount] = useState(null);
  const [accountPasswordDraft, setAccountPasswordDraft] = useState(emptyAccountPasswordDraft);
  const [editingAccount, setEditingAccount] = useState(null);
  const [accountEditDraft, setAccountEditDraft] = useState(emptyAccountEditDraft);
  const [isAdminProfileModalOpen, setIsAdminProfileModalOpen] = useState(false);
  const [adminProfileDraft, setAdminProfileDraft] = useState(emptyAdminProfileDraft);
  const [namedPhoneDraft, setNamedPhoneDraft] = useState({ name: '', phoneNumber: '' });
  const [editingNamedPhoneId, setEditingNamedPhoneId] = useState(null);
  const [adminProfileBusy, setAdminProfileBusy] = useState(false);
  const [adminProfileError, setAdminProfileError] = useState('');
  const [adminProfileSuccess, setAdminProfileSuccess] = useState('');
  const [adminPasswordDraft, setAdminPasswordDraft] = useState(emptyAdminPasswordDraft);
  const [adminPasswordBusy, setAdminPasswordBusy] = useState(false);
  const [adminPasswordError, setAdminPasswordError] = useState('');
  const [adminPasswordSuccess, setAdminPasswordSuccess] = useState('');

  const [scheduleExportDate, setScheduleExportDate] = useState(
    () => toLocalDateTimeInput(new Date()).slice(0, 10)
  );
  const [scheduleViewMode, setScheduleViewMode] = useState('calendar');
  const [scheduleVehicleFilter, setScheduleVehicleFilter] = useState('all');
  const [scheduleDriverFilter, setScheduleDriverFilter] = useState('all');
  const [scheduleDayDetail, setScheduleDayDetail] = useState(null);
  const [isApprovedTicketHistoryOpen, setIsApprovedTicketHistoryOpen] = useState(false);
  const [approvedTicketHistoryFrom, setApprovedTicketHistoryFrom] = useState('');
  const [approvedTicketHistoryTo, setApprovedTicketHistoryTo] = useState('');
  const [isApprovedTicketHistoryDatePickerOpen, setIsApprovedTicketHistoryDatePickerOpen] = useState(false);
  const [approvedTicketHistoryCalendarMonth, setApprovedTicketHistoryCalendarMonth] = useState(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), 1);
  });
  const [approvedTicketHistorySearch, setApprovedTicketHistorySearch] = useState('');
  const [scheduleStatusFilters, setScheduleStatusFilters] = useState({
    scheduled: true,
    on_going: true,
    completed: true,
    cancelled: true
  });
  const [highlightedScheduleIds, setHighlightedScheduleIds] = useState([]);
  const knownScheduleIdsRef = useRef(null);
  const [scheduleDownloadMessage, setScheduleDownloadMessage] = useState('');
  const [activeAdminNav, setActiveAdminNav] = useState(() => {
    return adminPageByHash[window.location.hash.slice(1)] || 'overview';
  });
  const [isAdminDarkMode, setIsAdminDarkMode] = useState(
    () => localStorage.getItem(adminThemeStorageKey) === 'dark'
  );
  const [adminNavSeenCountsByProfile, setAdminNavSeenCountsByProfile] = useState(loadAdminNavSeenCounts);
  const [adminSeenTicketRequestsByProfile, setAdminSeenTicketRequestsByProfile] = useState(loadAdminSeenTicketRequests);
  const [activeDriverNav, setActiveDriverNav] = useState(() => (
    ['overview', 'tickets', 'requests', 'personal-leave', 'accomplishments'].includes(window.location.hash.slice(1))
      ? window.location.hash.slice(1)
      : 'overview'
  ));
  const [driverAccomplishmentYear, setDriverAccomplishmentYear] = useState('');
  const [driverAccomplishmentMonth, setDriverAccomplishmentMonth] = useState('');
  const [driverTicketSearch, setDriverTicketSearch] = useState('');
  const [isDriverSettingsOpen, setIsDriverSettingsOpen] = useState(false);
  const [isEditingDriverName, setIsEditingDriverName] = useState(false);
  const [driverNameDraft, setDriverNameDraft] = useState('');
  const [driverNameBusy, setDriverNameBusy] = useState(false);
  const [driverNameError, setDriverNameError] = useState('');
  const [driverNameSuccess, setDriverNameSuccess] = useState('');
  const [isDriverLeaveModalOpen, setIsDriverLeaveModalOpen] = useState(false);
  const [driverLeaveDraft, setDriverLeaveDraft] = useState({
    startDate: '',
    endDate: '',
    reason: '',
    attachment: null
  });
  const [driverLeavePreviewUrl, setDriverLeavePreviewUrl] = useState('');
  const [driverLeaveBusy, setDriverLeaveBusy] = useState(false);
  const [driverLeaveError, setDriverLeaveError] = useState('');
  const [driverLeaveSuccess, setDriverLeaveSuccess] = useState('');
  const [leaveReviewBusyId, setLeaveReviewBusyId] = useState('');
  const [leaveReviewError, setLeaveReviewError] = useState('');
  const [isLeaveHistoryOpen, setIsLeaveHistoryOpen] = useState(false);
  const driverLeaveTriggerRef = useRef(null);
  const driverLeaveFileInputRef = useRef(null);
  const driverSettingsPopoverRef = useRef(null);
  const driverSettingsTriggerRef = useRef(null);
  const [isDriverNotificationsOpen, setIsDriverNotificationsOpen] = useState(false);
  const driverNotificationsPopoverRef = useRef(null);
  const driverNotificationsTriggerRef = useRef(null);
  const [isAdminNotificationsOpen, setIsAdminNotificationsOpen] = useState(false);
  const adminNotificationMenuRef = useRef(null);
  const adminNotificationPopoverRef = useRef(null);
  const adminNotificationTriggerRef = useRef(null);
  const [isAdminMapExpanded, setIsAdminMapExpanded] = useState(false);
  const adminMapPanelRef = useRef(null);
  const adminMapAnimationStartRef = useRef(null);
  const adminMapAnimationRef = useRef(null);

  useEffect(() => {
    localStorage.setItem(adminThemeStorageKey, isAdminDarkMode ? 'dark' : 'light');
  }, [isAdminDarkMode]);
  const updateAdminMapExpanded = useCallback((expanded) => {
    const panel = adminMapPanelRef.current;
    if (panel) {
      adminMapAnimationStartRef.current = panel.getBoundingClientRect();
      adminMapAnimationRef.current?.cancel();
    }
    setIsAdminMapExpanded(expanded);
  }, []);
  const [activeUserNav, setActiveUserNav] = useState(() => {
    const page = window.location.hash.slice(1);
    return userPageIds.has(page) ? page : 'overview';
  });
  const [isMobileNavigationOpen, setIsMobileNavigationOpen] = useState(false);
  const [userDashboardSearch, setUserDashboardSearch] = useState('');
  const [isUserNotificationsOpen, setIsUserNotificationsOpen] = useState(false);
  const userNotificationPopoverRef = useRef(null);
  const userNotificationsTriggerRef = useRef(null);
  const notificationAudioContextRef = useRef(null);
  const notificationAudioReadyRef = useRef(false);
  const playNotificationSound = useCallback(() => {
    const context = notificationAudioContextRef.current;
    if (!context || !notificationAudioReadyRef.current || context.state !== 'running') return;

    const now = context.currentTime;
    const gain = context.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(0.08, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.42);
    gain.connect(context.destination);

    [[740, 0], [880, 0.12]].forEach(([frequency, offset]) => {
      const tone = context.createOscillator();
      tone.type = 'sine';
      tone.frequency.setValueAtTime(frequency, now + offset);
      tone.connect(gain);
      tone.start(now + offset);
      tone.stop(now + offset + 0.28);
    });
  }, []);

  useEffect(() => {
    let isMounted = true;
    const removeUnlockListeners = () => {
      window.removeEventListener('pointerdown', unlockNotificationAudio);
      window.removeEventListener('keydown', unlockNotificationAudio);
    };
    const unlockNotificationAudio = () => {
      if (!window.AudioContext) return;

      let context = notificationAudioContextRef.current;
      if (!context || context.state === 'closed') {
        try {
          context = new window.AudioContext();
          notificationAudioContextRef.current = context;
        } catch (error) {
          console.warn('Could not initialize notification sounds.', error);
          return;
        }
      }

      if (context.state === 'running') {
        notificationAudioReadyRef.current = true;
        removeUnlockListeners();
        return;
      }

      context.resume().then(() => {
        if (!isMounted) return;
        notificationAudioReadyRef.current = context.state === 'running';
        if (notificationAudioReadyRef.current) removeUnlockListeners();
      }).catch((error) => {
        console.warn('Could not enable notification sounds.', error);
      });
    };

    window.addEventListener('pointerdown', unlockNotificationAudio);
    window.addEventListener('keydown', unlockNotificationAudio);
    return () => {
      isMounted = false;
      removeUnlockListeners();
      const context = notificationAudioContextRef.current;
      notificationAudioContextRef.current = null;
      notificationAudioReadyRef.current = false;
      if (context && context.state !== 'closed') {
        context.close().catch((error) => {
          console.warn('Could not close notification audio.', error);
        });
      }
    };
  }, []);

  useEffect(() => {
    if (!isMobileNavigationOpen) return undefined;
    const handleMobileNavigationKeyDown = (event) => {
      if (event.key === 'Escape') setIsMobileNavigationOpen(false);
    };
    window.addEventListener('keydown', handleMobileNavigationKeyDown);
    return () => window.removeEventListener('keydown', handleMobileNavigationKeyDown);
  }, [isMobileNavigationOpen]);
  const [assignmentTicket, setAssignmentTicket] = useState(null);
  const [rejectionTicket, setRejectionTicket] = useState(null);
  const [rejectionReason, setRejectionReason] = useState('');
  const [viewingTicket, setViewingTicket] = useState(null);
  const [editingTicketDetailsId, setEditingTicketDetailsId] = useState(null);
  const [ticketDetailsTravelDateDraft, setTicketDetailsTravelDateDraft] = useState('');
  const [ticketDetailsPassengerCountDraft, setTicketDetailsPassengerCountDraft] = useState('');
  const [ticketDetailsPassengerNamesDraft, setTicketDetailsPassengerNamesDraft] = useState([]);
  const [ticketDetailsEditBusy, setTicketDetailsEditBusy] = useState(false);
  const [ticketDetailsEditError, setTicketDetailsEditError] = useState('');
  const [ticketDetailsEditMessage, setTicketDetailsEditMessage] = useState('');
  const [editingTicketRequesterId, setEditingTicketRequesterId] = useState('');
  const [selectedRequesterUserIdDraft, setSelectedRequesterUserIdDraft] = useState('');
  const [requesterAssignmentBusy, setRequesterAssignmentBusy] = useState(false);
  const [requesterAssignmentError, setRequesterAssignmentError] = useState('');
  const [requesterAssignmentMessage, setRequesterAssignmentMessage] = useState('');
  const [editingSchedule, setEditingSchedule] = useState(null);
  const [scheduleEditDraft, setScheduleEditDraft] = useState({ driverId: '' });
  const [scheduleEditBusy, setScheduleEditBusy] = useState(false);
  const [scheduleEditError, setScheduleEditError] = useState('');
  const [tripTicket, setTripTicket] = useState(null);
  const [ticketMapExpanded, setTicketMapExpanded] = useState(false);
  const [assignmentDraft, setAssignmentDraft] = useState({
    driverId: '',
    vehicleId: '',
    departureAt: ''
  });
  const [workflowBusy, setWorkflowBusy] = useState(false);
  const [workflowError, setWorkflowError] = useState('');
  const [vehicleDraft, setVehicleDraft] = useState({
    plateNumber: '',
    model: '',
    vehicleType: ''
  });
  const [editingVehicle, setEditingVehicle] = useState(null);
  const [isAssignedVehiclesModalOpen, setIsAssignedVehiclesModalOpen] = useState(false);
  const [assignedVehicleMaintenanceBusyId, setAssignedVehicleMaintenanceBusyId] = useState(null);
  const [assignedVehicleMaintenanceError, setAssignedVehicleMaintenanceError] = useState('');
  const [highlightedVehicleId, setHighlightedVehicleId] = useState(null);
  const highlightedVehicleRowRef = useRef(null);
  const scrolledToHighlightedVehicleRef = useRef(null);
  const highlightedAccountRowRef = useRef(null);
  const scrolledToHighlightedAccountRef = useRef(null);
  const [vehicleBusy, setVehicleBusy] = useState(false);
  const [vehicleError, setVehicleError] = useState('');
  const [locationError, setLocationError] = useState('');
  const [arrivalError, setArrivalError] = useState('');
  const [arrivalPending, setArrivalPending] = useState(false);
  const [isMaintenanceModalOpen, setIsMaintenanceModalOpen] = useState(false);
  const [maintenanceReason, setMaintenanceReason] = useState('Flat tire');
  const [maintenanceNote, setMaintenanceNote] = useState('');
  const [maintenanceBusy, setMaintenanceBusy] = useState(false);
  const [maintenanceError, setMaintenanceError] = useState('');
  const [liveMaintenanceUpdateKey, setLiveMaintenanceUpdateKey] = useState(0);
  const lastLocationWriteRef = useRef(0);
  const arrivalTransitionTripRef = useRef(null);
  const activeDriverTrip = userData.profile?.role === 'driver'
    ? userData.schedules.find((trip) => (
      trip.driver_id === userData.profile.id
      && ['outbound', 'at_destination', 'returning'].includes(trip.status)
    ))
    : null;
  const activeTrackingSchedules = useMemo(() => userData.schedules.filter(
    (trip) => ['outbound', 'at_destination', 'returning'].includes(trip.status)
  ), [userData.schedules]);
  const activeTrackingScheduleIds = activeTrackingSchedules.map((trip) => trip.id);
  const activeTrackingScheduleKey = activeTrackingScheduleIds.join(',');
  const activeDriverSchedules = useMemo(
    () => activeDriverTrip ? [activeDriverTrip] : [],
    [activeDriverTrip]
  );
  useEffect(() => {
    if (!driverLeaveDraft.attachment) {
      setDriverLeavePreviewUrl('');
      return undefined;
    }

    const previewUrl = URL.createObjectURL(driverLeaveDraft.attachment);
    setDriverLeavePreviewUrl(previewUrl);
    return () => URL.revokeObjectURL(previewUrl);
  }, [driverLeaveDraft.attachment]);
  useEffect(() => {
    if (!registrationDraft.idPhoto) {
      setRegistrationPhotoPreviewUrl('');
      return undefined;
    }

    const previewUrl = URL.createObjectURL(registrationDraft.idPhoto);
    setRegistrationPhotoPreviewUrl(previewUrl);
    return () => URL.revokeObjectURL(previewUrl);
  }, [registrationDraft.idPhoto]);
  useEffect(() => () => {
    registrationCameraStreamRef.current?.getTracks().forEach((track) => track.stop());
  }, []);
  useEffect(() => {
    if (!registrationCameraOpen) return undefined;
    const stream = registrationCameraStreamRef.current;
    const video = registrationCameraVideoRef.current;
    if (!stream || !video) return undefined;

    video.srcObject = stream;
    video.play().catch(() => {
      setRegistrationCameraError('The camera preview could not start. Check camera permissions and try again.');
    });
    return () => {
      video.srcObject = null;
    };
  }, [registrationCameraOpen]);
  useEffect(() => {
    const syncAdminPageFromHash = () => {
      setActiveAdminNav(adminPageByHash[window.location.hash.slice(1)] || 'overview');
      window.scrollTo(0, 0);
    };
    syncAdminPageFromHash();
    window.addEventListener('hashchange', syncAdminPageFromHash);
    window.addEventListener('popstate', syncAdminPageFromHash);
    return () => {
      window.removeEventListener('hashchange', syncAdminPageFromHash);
      window.removeEventListener('popstate', syncAdminPageFromHash);
    };
  }, []);
  useEffect(() => {
    const syncDriverPageFromHash = () => {
      const hash = window.location.hash.slice(1);
      setActiveDriverNav(
        ['overview', 'tickets', 'requests', 'personal-leave', 'accomplishments'].includes(hash)
          ? hash
          : 'overview'
      );
      window.scrollTo(0, 0);
    };
    syncDriverPageFromHash();
    window.addEventListener('hashchange', syncDriverPageFromHash);
    window.addEventListener('popstate', syncDriverPageFromHash);
    return () => {
      window.removeEventListener('hashchange', syncDriverPageFromHash);
      window.removeEventListener('popstate', syncDriverPageFromHash);
    };
  }, []);
  useEffect(() => {
    const syncUserPageFromHash = () => {
      const page = window.location.hash.slice(1);
      setActiveUserNav(userPageIds.has(page) ? page : 'overview');
      setIsUserNotificationsOpen(false);
      window.scrollTo(0, 0);
    };
    syncUserPageFromHash();
    window.addEventListener('hashchange', syncUserPageFromHash);
    window.addEventListener('popstate', syncUserPageFromHash);
    return () => {
      window.removeEventListener('hashchange', syncUserPageFromHash);
      window.removeEventListener('popstate', syncUserPageFromHash);
    };
  }, []);
  useEffect(() => {
    if (!highlightedVehicleId || !userData.vehicles.some((vehicle) => vehicle.id === highlightedVehicleId)) {
      return undefined;
    }

    const timeoutId = window.setTimeout(() => setHighlightedVehicleId(null), 8000);
    return () => window.clearTimeout(timeoutId);
  }, [highlightedVehicleId, userData.vehicles]);
  useEffect(() => {
    if (
      !highlightedVehicleId
      || scrolledToHighlightedVehicleRef.current === highlightedVehicleId
      || !userData.vehicles.some((vehicle) => vehicle.id === highlightedVehicleId)
    ) return;
    scrolledToHighlightedVehicleRef.current = highlightedVehicleId;
    highlightedVehicleRowRef.current?.scrollIntoView({
      behavior: prefersReducedMotion ? 'auto' : 'smooth',
      block: 'center'
    });
  }, [highlightedVehicleId, prefersReducedMotion, userData.vehicles]);
  useEffect(() => {
    if (userData.loading) return;

    const currentIds = new Set(
      userData.schedules.map((trip) => trip.id).filter(Boolean)
    );

    if (knownScheduleIdsRef.current === null) {
      knownScheduleIdsRef.current = currentIds;
      return;
    }

    const addedIds = [...currentIds].filter((id) => !knownScheduleIdsRef.current.has(id));
    knownScheduleIdsRef.current = currentIds;
    if (!addedIds.length) return;

    setHighlightedScheduleIds(addedIds);
    const firstAddedTrip = userData.schedules.find((trip) => trip.id === addedIds[0]);
    const firstAddedDate = firstAddedTrip ? getScheduleDateKey(firstAddedTrip) : '';
    if (firstAddedDate) {
      setScheduleViewMode('calendar');
      setScheduleExportDate(firstAddedDate);
    }
  }, [userData.loading, userData.schedules]);
  useEffect(() => {
    if (!highlightedScheduleIds.length) return undefined;

    const timeoutId = window.setTimeout(() => setHighlightedScheduleIds([]), 8000);
    return () => window.clearTimeout(timeoutId);
  }, [highlightedScheduleIds]);
  useLayoutEffect(() => {
    const panel = adminMapPanelRef.current;
    const startRect = adminMapAnimationStartRef.current;
    adminMapAnimationStartRef.current = null;
    if (!panel || !startRect || prefersReducedMotion) return undefined;

    const endRect = panel.getBoundingClientRect();
    if (!endRect.width || !endRect.height) return undefined;

    const animation = panel.animate([
      {
        transformOrigin: 'top left',
        transform: `translate(${startRect.left - endRect.left}px, ${startRect.top - endRect.top}px) scale(${startRect.width / endRect.width}, ${startRect.height / endRect.height})`
      },
      {
        transformOrigin: 'top left',
        transform: 'none'
      }
    ], {
      duration: 420,
      easing: 'cubic-bezier(0.22, 1, 0.36, 1)'
    });
    adminMapAnimationRef.current = animation;
    animation.addEventListener('finish', () => {
      if (adminMapAnimationRef.current === animation) adminMapAnimationRef.current = null;
    }, { once: true });
    animation.addEventListener('cancel', () => {
      if (adminMapAnimationRef.current === animation) adminMapAnimationRef.current = null;
    }, { once: true });

    return () => animation.cancel();
  }, [isAdminMapExpanded, prefersReducedMotion]);
  useEffect(() => {
    if (!isAdminMapExpanded) return undefined;

    const previousOverflow = document.body.style.overflow;
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') updateAdminMapExpanded(false);
    };
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isAdminMapExpanded, updateAdminMapExpanded]);
  const profileBackedAccounts = userData.profile?.role === 'admin'
    ? userData.profiles
      .filter((profile) => ['user', 'driver', 'admin', 'guard'].includes(profile.role))
      .filter((profile) => !createdAccounts.some((account) => (
        account.auth_user_id === profile.id
        || String(account.username || '').trim().toLowerCase()
          === String(profile.full_name || '').trim().toLowerCase()
        || String(account.username || '').trim().toLowerCase()
          === String(profile.email || '').split('@')[0].trim().toLowerCase()
      )))
      .map((profile) => ({
        id: profile.id,
        auth_user_id: profile.id,
        username: profile.email?.split('@')[0] || profile.full_name || 'Unnamed account',
        login_identifier: profile.email?.toLowerCase().endsWith(`@${internalAuthDomain}`)
          ? profile.email.split('@')[0]
          : profile.email || profile.full_name || 'Unnamed account',
        email: profile.email || '',
        full_name: profile.full_name || 'Unnamed account',
        role: profile.role,
        department: profile.department || '',
        phone_number: profile.phone_number || '',
        employee_id: profile.employee_id || '',
        status: 'Active',
        can_manage: false
      }))
    : [];
  const accountsForDisplay = [...createdAccounts, ...profileBackedAccounts];
  const existingCustomDepartments = [...new Set(
    accountsForDisplay
      .map((account) => account.department)
      .filter((department) => (
        typeof department === 'string'
        && !userDepartments.includes(department)
        && isAllowedUserDepartment(department)
      ))
  )];
  const existingDepartmentNames = new Set([
    ...userDepartments,
    ...accountsForDisplay.map((account) => account.department).filter(Boolean)
  ].map(normalizeDepartmentName));
  const isDuplicateManualDepartment = (
    accountDraft.role === 'user'
    && accountDraft.departmentManual
    && Boolean(accountDraft.customDepartment.trim())
    && existingDepartmentNames.has(normalizeDepartmentName(accountDraft.customDepartment))
  );
  const adminNavSeenCounts = adminNavSeenCountsByProfile[userData.profile?.id] || {};
  const highlightedAccountIsAvailable = accountsForDisplay.some(
    (account) => String(account.id) === String(highlightedAccountId)
  );

  useEffect(() => {
    if (!accountCreatedNotice) return undefined;
    const timeoutId = window.setTimeout(() => setAccountCreatedNotice(''), 5000);
    return () => window.clearTimeout(timeoutId);
  }, [accountCreatedNotice]);

  useEffect(() => {
    if (!highlightedAccountId || !highlightedAccountIsAvailable) return undefined;
    const timeoutId = window.setTimeout(() => setHighlightedAccountId(null), 8000);
    return () => window.clearTimeout(timeoutId);
  }, [highlightedAccountId, highlightedAccountIsAvailable]);

  useEffect(() => {
    if (
      !highlightedAccountId
      || !highlightedAccountIsAvailable
      || scrolledToHighlightedAccountRef.current === highlightedAccountId
    ) return;
    scrolledToHighlightedAccountRef.current = highlightedAccountId;
    highlightedAccountRowRef.current?.scrollIntoView({
      behavior: prefersReducedMotion ? 'auto' : 'smooth',
      block: 'center'
    });
  }, [highlightedAccountId, highlightedAccountIsAvailable, prefersReducedMotion]);

  useEffect(() => {
    const lookupId = ++bookingLocationLookupRef.current;
    if (!isBookingOpen || !editingTicket) return undefined;

    const origin = bookingDraft.origin.trim();
    const coordinates = parseLocationCoordinates(origin);
    if (!coordinates) {
      setBookingLocationBusy(false);
      return undefined;
    }

    const controller = new AbortController();
    setBookingLocationBusy(true);
    setBookingLocationMessage('Finding a name for the pickup location…');
    reverseGeocodeLocation(coordinates.latitude, coordinates.longitude, controller.signal)
      .then((location) => {
        if (lookupId !== bookingLocationLookupRef.current) return;
        setBookingDraft((current) => (
          current.origin.trim() === origin ? { ...current, origin: location } : current
        ));
        setBookingLocationMessage('Pickup location name added.');
      })
      .catch((error) => {
        if (lookupId !== bookingLocationLookupRef.current || error.name === 'AbortError') return;
        setBookingLocationError(`Could not find a name for the pickup location: ${error.message}`);
      })
      .finally(() => {
        if (lookupId === bookingLocationLookupRef.current) setBookingLocationBusy(false);
      });

    return () => controller.abort();
  }, [bookingDraft.origin, editingTicket, isBookingOpen]);

  useEffect(() => {
    if (!isUserNotificationsOpen) return undefined;

    const handlePointerDown = (event) => {
      if (!userNotificationPopoverRef.current?.contains(event.target)) {
        setIsUserNotificationsOpen(false);
      }
    };
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        setIsUserNotificationsOpen(false);
        userNotificationsTriggerRef.current?.focus();
      }
    };

    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isUserNotificationsOpen]);

  useEffect(() => {
    if (!isDriverSettingsOpen) return undefined;

    const handlePointerDown = (event) => {
      if (!driverSettingsPopoverRef.current?.contains(event.target)) {
        setIsDriverSettingsOpen(false);
      }
    };
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        setIsDriverSettingsOpen(false);
        driverSettingsTriggerRef.current?.focus();
      }
    };

    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isDriverSettingsOpen]);

  useEffect(() => {
    if (!isDriverLeaveModalOpen) return undefined;

    const handleKeyDown = (event) => {
      if (event.key === 'Escape' && !driverLeaveBusy) {
        setIsDriverLeaveModalOpen(false);
        driverLeaveTriggerRef.current?.focus();
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [driverLeaveBusy, isDriverLeaveModalOpen]);

  useEffect(() => {
    if (!isDriverNotificationsOpen) return undefined;

    const handlePointerDown = (event) => {
      if (
        !driverNotificationsPopoverRef.current?.contains(event.target)
        && !driverNotificationsTriggerRef.current?.contains(event.target)
      ) {
        setIsDriverNotificationsOpen(false);
      }
    };
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        setIsDriverNotificationsOpen(false);
        driverNotificationsTriggerRef.current?.focus();
      }
    };

    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isDriverNotificationsOpen]);

  useEffect(() => {
    if (!isAdminNotificationsOpen) return undefined;

    const handlePointerDown = (event) => {
      if (
        !adminNotificationMenuRef.current?.contains(event.target)
        && !adminNotificationPopoverRef.current?.contains(event.target)
      ) {
        setIsAdminNotificationsOpen(false);
      }
    };
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        setIsAdminNotificationsOpen(false);
        adminNotificationTriggerRef.current?.focus();
      }
    };

    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isAdminNotificationsOpen]);

  useEffect(() => {
    let isMounted = true;

    const loadUserData = async () => {
      if (!supabase) {
        const message = 'Supabase not configured. Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in .env';
        setDbStatus(message);
        setUserData({ ...emptyUserData, loading: false, error: message });
        return;
      }

      try {
        const { data: { session }, error: sessionError } = await supabase.auth.getSession();
        if (sessionError) throw new Error(`Could not check the signed-in session: ${sessionError.message}`);
        if (!session?.user) {
          if (isMounted) {
            setDbStatus('Supabase connected successfully');
            setUserData({
              ...emptyUserData,
              loading: false,
              error: 'Sign in with a Supabase account to view private trip data.',
              authRequired: true
            });
          }
          return;
        }

        const user = session.user;
        let profileQuery = await supabase
          .from('profiles')
          .select('id, full_name, first_name, middle_name, last_name, suffix, phone_number, named_phone_numbers, avatar_path, role, department')
          .eq('id', user.id)
          .limit(1);
        let { data: profiles, error: profileError } = profileQuery;
        if (profileError?.message?.includes('named_phone_numbers') && profileError.message.includes('does not exist')) {
          profileQuery = await supabase
            .from('profiles')
            .select('id, full_name, first_name, middle_name, last_name, suffix, phone_number, avatar_path, role, department')
            .eq('id', user.id)
            .limit(1);
          ({ data: profiles, error: profileError } = profileQuery);
        }
        if (profileError) {
          throw new Error(`Could not load profiles: ${profileError.message}`);
        }

        let profile = profiles?.[0] || null;
        if (!profile) {
          if (isMounted) {
            setDbStatus('Supabase connected successfully');
            setUserData({
              ...emptyUserData,
              profile: null,
              loading: false,
              error: 'No profile is linked to this Supabase account.',
              authRequired: true
            });
          }
          return;
        }
        profile = { ...profile, username: user.user_metadata?.username || '' };

        const pendingPhotoKey = user.email ? getPendingProfilePhotoKey(user.email) : '';
        const pendingPhoto = pendingPhotoKey ? localStorage.getItem(pendingPhotoKey) : null;
        if (pendingPhoto) {
          const { dataUrl } = JSON.parse(pendingPhoto);
          if (!dataUrl) throw new Error('The saved profile photo is invalid. Please select it again.');
          const avatarPath = await uploadProfilePhoto(user.id, dataUrl);
          localStorage.removeItem(pendingPhotoKey);
          profile = { ...profile, avatar_path: avatarPath };
        }

        if (profile.avatar_path) {
          const { data: avatar, error: avatarError } = await supabase.storage
            .from(profilePhotoBucket)
            .createSignedUrl(profile.avatar_path, 60 * 60);
          if (avatarError) throw new Error(`Could not load profile photo: ${avatarError.message}`);
          profile = { ...profile, avatar_url: avatar.signedUrl };
        }

        const leaveRequestsQuery = profile.role === 'admin' || profile.role === 'driver'
          ? supabase
            .from('personal_leave_requests')
            .select('*')
            .order('created_at', { ascending: false })
            .limit(100)
          : Promise.resolve({ data: [], error: null });
        const visibleLeaveRequestsQuery = profile.role === 'driver'
          ? leaveRequestsQuery.eq('user_id', profile.id)
          : leaveRequestsQuery;

        let ticketsQuery = supabase.from('tickets').select('*').order('created_at', { ascending: false });
        if (profile.role === 'guard') {
          ticketsQuery = ticketsQuery.in('status', ['approved', 'completed']);
        } else if (profile.role !== 'admin') {
          ticketsQuery = ticketsQuery.eq('user_id', profile.id);
        }

        let schedulesQuery = supabase
          .from('trip_schedules')
          .select('*')
          .order('departure_at', { ascending: false });
        if (profile.role === 'driver') {
          schedulesQuery = schedulesQuery.or(`requester_id.eq.${profile.id},driver_id.eq.${profile.id}`);
        } else if (profile.role !== 'admin' && profile.role !== 'guard') {
          schedulesQuery = schedulesQuery.eq('requester_id', profile.id);
        }

        const [
          ticketsResult,
          schedulesResult,
          notificationsResult,
          vehiclesResult,
          profilesResult,
          leaveRequestsResult,
          emergencyContactResult,
          emergencyNamedContactsResult
        ] = await Promise.all([
          ticketsQuery,
          schedulesQuery,
          supabase.from('notifications').select('*').eq('user_id', profile.id).order('created_at', { ascending: false }),
          supabase.from('vehicles').select('*').order('plate_number'),
          profile.role === 'admin'
            ? supabase.from('profiles').select('id, full_name, role, department, phone_number, email, employee_id').order('full_name')
            : Promise.resolve({ data: [], error: null }),
          visibleLeaveRequestsQuery,
          profile.role === 'driver'
            ? supabase.rpc('driver_get_emergency_contact_number')
            : profile.role === 'user'
              ? supabase.rpc('user_get_admin_emergency_contact_number')
              : Promise.resolve({ data: null, error: null }),
          profile.role === 'driver'
            ? supabase.rpc('driver_get_admin_emergency_contacts')
            : profile.role === 'user'
              ? supabase.rpc('user_get_admin_emergency_contacts')
              : Promise.resolve({ data: [], error: null })
        ]);

        if (ticketsResult.error) throw new Error(`Could not load tickets: ${ticketsResult.error.message}`);
        if (schedulesResult.error) throw new Error(`Could not load trip schedules: ${schedulesResult.error.message}`);
        if (notificationsResult.error) throw new Error(`Could not load notifications: ${notificationsResult.error.message}`);
        if (vehiclesResult.error) throw new Error(`Could not load vehicles: ${vehiclesResult.error.message}`);
        if (profilesResult.error) throw new Error(`Could not load account profiles: ${profilesResult.error.message}`);
        const leaveRequestsUnavailable = leaveRequestsResult.error
          && (
            leaveRequestsResult.error.code === 'PGRST205'
            || leaveRequestsResult.error.message.includes("Could not find the table 'public.personal_leave_requests'")
          );
        if (leaveRequestsResult.error && !leaveRequestsUnavailable) {
          throw new Error(`Could not load personal leave requests: ${leaveRequestsResult.error.message}`);
        }

        let visibleProfiles = profilesResult.data || [];
        if (profile.role === 'driver') {
          const { data: requesterProfiles, error: requesterProfilesError } = await supabase
            .rpc('driver_get_assigned_requester_profiles');
          if (requesterProfilesError) {
            throw new Error(`Could not load requester details: ${requesterProfilesError.message}`);
          }
          visibleProfiles = requesterProfiles || [];
        }

        const activeScheduleIds = profile.role === 'guard'
          ? []
          : (schedulesResult.data || [])
          .filter((trip) => ['outbound', 'at_destination', 'returning'].includes(trip.status))
          .map((trip) => trip.id);
        const locationsResult = activeScheduleIds.length
          ? await supabase
            .from('vehicle_locations')
            .select('*')
            .in('trip_schedule_id', activeScheduleIds)
            .order('recorded_at', { ascending: false })
            .limit(200)
          : { data: [], error: null };
        if (locationsResult.error) throw new Error(`Could not load vehicle locations: ${locationsResult.error.message}`);

        const leaveRequests = await Promise.all((leaveRequestsResult.data || []).map(async (request) => {
          const { data: attachment, error: attachmentError } = await supabase.storage
            .from(personalLeaveEvidenceBucket)
            .createSignedUrl(request.attachment_path, 60 * 60);
          if (attachmentError) {
            throw new Error(`Could not open leave-request attachment: ${attachmentError.message}`);
          }
          return { ...request, attachment_url: attachment.signedUrl };
        }));

        if (emergencyNamedContactsResult.error) {
          console.error(
            'Could not load named emergency contacts:',
            emergencyNamedContactsResult.error.message
          );
        }

        if (isMounted) {
          setDbStatus('Supabase connected successfully');
          setUserData({
            profile,
            tickets: ticketsResult.data || [],
            schedules: schedulesResult.data || [],
            vehicles: vehiclesResult.data || [],
            profiles: visibleProfiles,
            drivers: (profilesResult.data || []).filter((item) => item.role === 'driver'),
            leaveRequests,
            leaveRequestsError: leaveRequestsUnavailable
              ? 'Personal leave is unavailable because its database migration has not been applied yet.'
              : '',
            locations: locationsResult.data || [],
            notifications: notificationsResult.data || [],
            adminEmergencyContactNumber: emergencyContactResult.data || null,
            adminEmergencyNamedContacts: [
              ...parseNamedPhoneContacts(emergencyNamedContactsResult.data),
              ...loadNamedPhoneNumbers()
            ].filter((contact, index, contacts) => (
              contact?.phoneNumber
              && contacts.findIndex((item) => item?.phoneNumber === contact.phoneNumber) === index
            )),
            adminEmergencyContactError: emergencyContactResult.error
              ? `Could not load the Admin emergency contact: ${emergencyContactResult.error.message}`
              : '',
            loading: false,
            error: '',
            authRequired: false
          });
        }
      } catch (error) {
        const message = `Supabase data error: ${error.message}`;
        if (isMounted) {
          setDbStatus(message);
          setUserData({ ...emptyUserData, loading: false, error: message });
        }
      }
    };

    loadUserData();
    return () => {
      isMounted = false;
    };
  }, [refreshKey]);

  useEffect(() => {
    if (!supabase || userData.profile?.role !== 'admin') {
      setCreatedAccounts([]);
      setRegistrationRequests([]);
      setAccountListError('');
      return undefined;
    }

    let isMounted = true;
    const loadManagedAccounts = async () => {
      setAccountListError('');
      try {
        const data = await invokeManagedAccountAction({ action: 'list' });
        if (!Array.isArray(data?.accounts)) {
          throw new Error(data?.error || 'The account list could not be loaded.');
        }
        if (isMounted) setCreatedAccounts(data.accounts);
        if (!Array.isArray(data?.registration_requests)) {
          throw new Error('ID registration review is unavailable. Deploy the updated manage-accounts function.');
        }
        if (isMounted) setRegistrationRequests(data.registration_requests);
      } catch (error) {
        if (isMounted) setAccountListError(`Could not load account details: ${error.message}`);
      }
    };

    loadManagedAccounts();
    return () => {
      isMounted = false;
    };
  }, [userData.profile?.id, userData.profile?.role, refreshKey]);

  useEffect(() => {
    const profileId = userData.profile?.id;
    if (!supabase || !profileId) return undefined;

    const refreshUserData = () => setRefreshKey((key) => key + 1);
    const refreshVisibleLocation = (payload) => {
      const location = payload.new;
      if (!location?.trip_schedule_id) return;

      setUserData((current) => {
        if (!current.schedules.some((trip) => trip.id === location.trip_schedule_id)) return current;

        return { ...current, locations: mergeVehicleLocation(current.locations, location) };
      });
    };
    const refreshNotificationData = (payload) => {
      if (payload.eventType === 'INSERT') playNotificationSound();
      refreshUserData();
    };
    const refreshVehicle = (payload) => {
      const vehicle = payload.new;
      if (!vehicle?.id) {
        refreshUserData();
        return;
      }
      setUserData((current) => ({
        ...current,
        vehicles: current.vehicles.some((item) => item.id === vehicle.id)
          ? current.vehicles.map((item) => (
            item.id === vehicle.id ? { ...item, ...vehicle } : item
          ))
          : [...current.vehicles, vehicle]
      }));
      setLiveMaintenanceUpdateKey((key) => key + 1);
    };
    const channel = supabase
      .channel(`trip-workflow-${profileId}`)
      .on('postgres_changes', {
        event: '*',
        schema: 'public',
        table: 'tickets'
      }, refreshUserData)
      .on('postgres_changes', {
        event: '*',
        schema: 'public',
        table: 'trip_schedules'
      }, refreshUserData)
      .on('postgres_changes', {
        event: '*',
        schema: 'public',
        table: 'notifications',
        filter: `user_id=eq.${profileId}`
      }, refreshNotificationData)
      .on('postgres_changes', {
        event: '*',
        schema: 'public',
        table: 'personal_leave_requests'
      }, refreshUserData)
      .on('postgres_changes', {
        event: '*',
        schema: 'public',
        table: 'vehicles'
      }, refreshVehicle)
      .on('postgres_changes', {
        event: '*',
        schema: 'public',
        table: 'profiles'
      }, refreshUserData)
      .on('postgres_changes', {
        event: 'INSERT',
        schema: 'public',
        table: 'vehicle_locations'
      }, refreshVisibleLocation)
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [userData.profile?.id, playNotificationSound]);

  useEffect(() => {
    const profileId = userData.profile?.id;
    if (
      !supabase
      || !profileId
      || userData.profile?.role === 'driver'
      || !activeTrackingScheduleIds.length
    ) return undefined;

    let isMounted = true;
    let isLoading = false;
    const refreshVisibleLocations = async () => {
      if (isLoading) return;
      isLoading = true;

      try {
        const { data, error } = await supabase
          .from('vehicle_locations')
          .select('*')
          .in('trip_schedule_id', activeTrackingScheduleIds)
          .order('recorded_at', { ascending: false })
          .limit(200);
        if (error) throw error;

        if (isMounted) {
          setUserData((current) => ({
            ...current,
            locations: (data || []).reduce(mergeVehicleLocation, current.locations)
          }));
        }
      } catch (error) {
        console.error('Could not refresh live vehicle locations:', error.message);
      } finally {
        isLoading = false;
      }
    };

    const intervalId = window.setInterval(refreshVisibleLocations, 5000);
    return () => {
      isMounted = false;
      window.clearInterval(intervalId);
    };
  }, [userData.profile?.id, userData.profile?.role, activeTrackingScheduleKey]);

  useEffect(() => {
    if (!activeDriverTrip || !supabase) {
      setLocationError('');
      setArrivalError('');
      setArrivalPending(false);
      return undefined;
    }
    if (!navigator.geolocation) {
      setLocationError('This browser does not support location sharing.');
      setArrivalPending(false);
      return undefined;
    }

    let isMounted = true;
    const isOutbound = activeDriverTrip.status === 'outbound';
    const destinationController = new AbortController();
    setLocationError('');
    setArrivalError('');
    setArrivalPending(false);
    const destinationCoordinatesPromise = isOutbound
      ? findDestinationCoordinates(activeDriverTrip.destination, destinationController.signal)
        .then((coordinates) => {
          if (isMounted) setArrivalError('');
          return coordinates;
        })
        .catch((error) => {
          if (isMounted && !destinationController.signal.aborted) {
            setArrivalError(`Automatic arrival is unavailable: ${error.message}`);
          }
          return null;
        })
      : Promise.resolve(null);

    const attemptAutomaticArrival = async (position) => {
      if (!isOutbound || arrivalTransitionTripRef.current === activeDriverTrip.id) return;

      const destinationCoordinates = await destinationCoordinatesPromise;
      if (
        !destinationCoordinates
        || !isMounted
        || arrivalTransitionTripRef.current === activeDriverTrip.id
      ) return;

      const { latitude, longitude, accuracy } = position.coords;
      if (
        !Number.isFinite(latitude)
        || !Number.isFinite(longitude)
        || latitude < -90
        || latitude > 90
        || longitude < -180
        || longitude > 180
        || !Number.isFinite(accuracy)
        || accuracy < 0
      ) return;
      const distance = getDistanceMeters(
        { latitude, longitude },
        destinationCoordinates
      );
      if (distance + accuracy > DRIVER_ARRIVAL_RADIUS_METERS) return;

      arrivalTransitionTripRef.current = activeDriverTrip.id;
      setArrivalPending(true);
      setArrivalError('');
      setWorkflowError('');
      try {
        const { error } = await supabase.rpc('driver_update_trip_status', {
          p_trip_schedule_id: activeDriverTrip.id,
          p_new_status: 'at_destination'
        });
        if (error) throw error;
        if (isMounted) setRefreshKey((key) => key + 1);
      } catch (error) {
        arrivalTransitionTripRef.current = null;
        if (isMounted) setWorkflowError(`Could not automatically mark arrival: ${error.message}`);
      } finally {
        if (isMounted) setArrivalPending(false);
      }
    };

    const handlePosition = async (position) => {
      void attemptAutomaticArrival(position);

      const currentTime = Date.now();
      if (currentTime - lastLocationWriteRef.current < 5000) return;
      lastLocationWriteRef.current = currentTime;

      try {
        const location = {
          trip_schedule_id: activeDriverTrip.id,
          latitude: position.coords.latitude,
          longitude: position.coords.longitude,
          accuracy_meters: Number.isFinite(position.coords.accuracy) ? position.coords.accuracy : null,
          recorded_at: new Date().toISOString()
        };
        const { data: insertedLocation, error } = await supabase
          .from('vehicle_locations')
          .insert(location)
          .select('id')
          .single();
        if (error) throw error;
        if (isMounted) {
          setUserData((current) => ({
            ...current,
            locations: mergeVehicleLocation(current.locations, {
              ...location,
              id: insertedLocation.id
            })
          }));
          setLocationError('');
        }
      } catch (error) {
        if (isMounted) setLocationError(`Could not share the vehicle location: ${error.message}`);
      }
    };
    const handlePositionError = (error) => {
      if (!isMounted) return;
      const message = error.code === 1
        ? 'Location permission was denied. Allow location access to share this trip.'
        : error.code === 2
          ? 'The device could not determine its location.'
          : 'Location timed out. Keep the Driver dashboard open and try again.';
      setLocationError(message);
    };

    const watchId = navigator.geolocation.watchPosition(handlePosition, handlePositionError, {
      enableHighAccuracy: true,
      maximumAge: 5000,
      timeout: 20000
    });

    return () => {
      isMounted = false;
      destinationController.abort();
      navigator.geolocation.clearWatch(watchId);
    };
  }, [activeDriverTrip?.id, activeDriverTrip?.status]);

  const handleAuthSubmit = async (event) => {
    event.preventDefault();
    setAuthError('');
    setAuthBusy(true);

    try {
      if (!supabase) throw new Error('Supabase is not configured.');

      const { data, error } = await supabase.auth.signInWithPassword({
        email: authRole === 'admin'
          ? getInternalAuthEmail(authEmail)
          : authEmail.trim().includes('@')
            ? authEmail.trim()
            : getInternalAuthEmail(authEmail),
        password: authPassword
      });
      if (error) throw error;

      const signedInUser = data.user;
      if (!signedInUser) throw new Error("Could not verify this account's portal.");

      const { data: profile, error: profileError } = await supabase
        .from('profiles')
        .select('role')
        .eq('id', signedInUser.id)
        .maybeSingle();
      if (profileError) {
        const { error: signOutError } = await supabase.auth.signOut();
        if (signOutError) {
          throw new Error(`Could not verify this account's portal: ${profileError.message}. Sign out also failed: ${signOutError.message}`);
        }
        throw new Error(`Could not verify this account's portal: ${profileError.message}`);
      }

      if (profile && String(profile.role || '').toLowerCase() !== authRole) {
        const accountRole = String(profile.role || '').toLowerCase();
        const selectedPortal = `${authRole.charAt(0).toUpperCase()}${authRole.slice(1)}`;
        const accountPortal = ['user', 'admin', 'driver', 'guard'].includes(accountRole)
          ? `${accountRole.charAt(0).toUpperCase()}${accountRole.slice(1)}`
          : null;
        const { error: signOutError } = await supabase.auth.signOut();
        if (signOutError) {
          throw new Error(`This account can't access the ${selectedPortal} portal, and sign out failed: ${signOutError.message}`);
        }
        throw new Error(accountPortal
          ? `This account can't access the ${selectedPortal} portal. Please choose the ${accountPortal} portal to sign in.`
          : `This account can't access the ${selectedPortal} portal. Please contact an Admin.`);
      }

      if (rememberMe) {
        localStorage.setItem(rememberedUsernameKey, authEmail.trim());
      } else {
        localStorage.removeItem(rememberedUsernameKey);
      }

      setRefreshKey((key) => key + 1);
    } catch (error) {
      setAuthError(error.message);
    } finally {
      setAuthBusy(false);
    }
  };

  const handleSignOut = async () => {
    if (!supabase) return;
    const { error } = await supabase.auth.signOut();
    if (error) {
      setDbStatus(`Sign out failed: ${error.message}`);
      return;
    }

    localStorage.removeItem(rememberedUsernameKey);
    setAuthEmail('');
    setAuthPassword('');
    setAuthPasswordVisible(false);
    setRememberMe(false);
    setAuthError('');
    setUserData({ ...emptyUserData, loading: false, authRequired: true, error: 'Sign in to view your trip data.' });
    setRefreshKey((key) => key + 1);
  };

  const handleUpdateDriverName = async (event) => {
    event.preventDefault();
    setDriverNameError('');
    setDriverNameSuccess('');
    setDriverNameBusy(true);

    try {
      if (!supabase || userData.profile?.role !== 'driver' || !userData.profile.id) {
        throw new Error('Only a signed-in Driver can update this name.');
      }

      const fullName = driverNameDraft.trim();
      if (!fullName) throw new Error('Enter your full name.');
      if (fullName.length > 120) throw new Error('Your name must be 120 characters or fewer.');

      const { data, error } = await supabase
        .from('profiles')
        .update({ full_name: fullName })
        .eq('id', userData.profile.id)
        .select('id')
        .maybeSingle();
      if (error) throw new Error(`Could not save your name: ${error.message}`);
      if (!data) throw new Error('Could not find your Driver profile to update.');

      setUserData((current) => ({
        ...current,
        profile: current.profile
          ? { ...current.profile, full_name: fullName }
          : current.profile
      }));
      setIsEditingDriverName(false);
      setDriverNameSuccess('Your full name has been updated.');
    } catch (error) {
      setDriverNameError(error.message);
    } finally {
      setDriverNameBusy(false);
    }
  };

  const handleOpenAdminProfile = () => {
    const savedNamedNumbers = Array.isArray(userData.profile?.named_phone_numbers)
      ? userData.profile.named_phone_numbers
        .filter((item) => item && typeof item === 'object')
        .map((item) => ({
          id: String(item.id || ''),
          name: String(item.name || '').trim(),
          phoneNumber: normalizePhilippineMobileNumber(item.phoneNumber || item.phone_number)
        }))
        .filter((item) => item.name && /^9\d{9}$/.test(item.phoneNumber))
      : [];
    const localNamedNumbers = loadNamedPhoneNumbers()
      .map((item) => ({
        id: String(item.id || ''),
        name: String(item.name || '').trim(),
        phoneNumber: normalizePhilippineMobileNumber(item.phoneNumber)
      }))
      .filter((item) => item.name && /^9\d{9}$/.test(item.phoneNumber));
    const mergedNamedNumbers = [...savedNamedNumbers, ...localNamedNumbers]
      .filter((item, index, items) => (
        items.findIndex((candidate) => candidate.phoneNumber === item.phoneNumber) === index
      ));
    setAdminProfileDraft({
      fullName: userData.profile?.full_name || '',
      phoneNumber: normalizePhilippineMobileNumber(userData.profile?.phone_number),
      namedPhoneNumbers: mergedNamedNumbers
    });
    setNamedPhoneDraft({ name: '', phoneNumber: '' });
    setEditingNamedPhoneId(null);
    setAdminPasswordDraft({ ...emptyAdminPasswordDraft });
    setAdminProfileError('');
    setAdminProfileSuccess('');
    setAdminPasswordError('');
    setAdminPasswordSuccess('');
    setIsAdminProfileModalOpen(true);
  };

  const handleOpenAdminSection = (sectionId, itemCount) => {
    if (sectionId !== 'settings') setActiveAdminNav(sectionId);
    if (!userData.profile?.id) return;

    const profileId = userData.profile.id;
    const profileCounts = adminNavSeenCountsByProfile[profileId] || {};
    const nextCounts = {
      ...adminNavSeenCountsByProfile,
      [profileId]: { ...profileCounts, [sectionId]: Math.max(0, Number(itemCount) || 0) }
    };
    setAdminNavSeenCountsByProfile(nextCounts);
    try {
      localStorage.setItem(adminNavSeenCountsStorageKey, JSON.stringify(nextCounts));
    } catch (error) {
      console.error('Could not save sidebar notification state.', error);
    }
  };
  const navigateAdminPage = (sectionId, itemCount, hash = sectionId) => {
    handleOpenAdminSection(sectionId, itemCount);
    setIsMobileNavigationOpen(false);
    const nextHash = `#${hash}`;
    if (window.location.hash !== nextHash) window.history.pushState(null, '', nextHash);
    window.scrollTo(0, 0);
  };
  const handleAdminPageLink = (event, sectionId, itemCount, hash = sectionId) => {
    event.preventDefault();
    navigateAdminPage(sectionId, itemCount, hash);
  };

  const handleSubmitDriverLeaveRequest = async (event) => {
    event.preventDefault();
    if (userData.leaveRequestsError) {
      setDriverLeaveError(userData.leaveRequestsError);
      return;
    }
    if (!supabase || userData.profile?.role !== 'driver') {
      setDriverLeaveError('Only signed-in drivers can submit a personal leave request.');
      return;
    }

    const { startDate, endDate, reason, attachment } = driverLeaveDraft;
    if (!startDate || !endDate || endDate < startDate) {
      setDriverLeaveError('Choose a valid leave date range.');
      return;
    }
    if (!reason.trim()) {
      setDriverLeaveError('Enter a reason for your leave request.');
      return;
    }
    if (!attachment) {
      setDriverLeaveError('Add a photo or image as supporting evidence.');
      return;
    }

    const allowedImageTypes = {
      'image/jpeg': 'jpg',
      'image/png': 'png',
      'image/webp': 'webp'
    };
    if (!allowedImageTypes[attachment.type]) {
      setDriverLeaveError('Choose a JPG, PNG, or WebP image.');
      return;
    }
    if (attachment.size > 5 * 1024 * 1024) {
      setDriverLeaveError('The image must be 5 MB or smaller.');
      return;
    }

    setDriverLeaveBusy(true);
    setDriverLeaveError('');
    setDriverLeaveSuccess('');
    let uploadedPath = '';
    try {
      const requestedPath = `${userData.profile.id}/${crypto.randomUUID()}.${allowedImageTypes[attachment.type]}`;
      const { data: uploadedFile, error: uploadError } = await supabase.storage
        .from(personalLeaveEvidenceBucket)
        .upload(requestedPath, attachment, {
          contentType: attachment.type,
          upsert: false
        });
      if (uploadError) throw new Error(`Could not upload the supporting image: ${uploadError.message}`);
      uploadedPath = uploadedFile.path;

      const { error: requestError } = await supabase
        .from('personal_leave_requests')
        .insert({
          user_id: userData.profile.id,
          start_date: startDate,
          end_date: endDate,
          reason: reason.trim(),
          attachment_path: uploadedFile.path
        });
      if (requestError) {
        const { error: cleanupError } = await supabase.storage
          .from(personalLeaveEvidenceBucket)
          .remove([uploadedFile.path]);
        if (cleanupError) {
          console.error('Could not remove the unattached leave evidence image:', cleanupError.message);
        }
        uploadedPath = '';
        throw new Error(`Could not send your leave request: ${requestError.message}`);
      }

      setDriverLeaveDraft({ startDate: '', endDate: '', reason: '', attachment: null });
      if (driverLeaveFileInputRef.current) driverLeaveFileInputRef.current.value = '';
      setDriverLeaveSuccess('Your personal leave request was sent to the Admin for review.');
      setRefreshKey((key) => key + 1);
    } catch (error) {
      if (uploadedPath) {
        const { error: cleanupError } = await supabase.storage
          .from(personalLeaveEvidenceBucket)
          .remove([uploadedPath]);
        if (cleanupError) {
          console.error('Could not remove the unattached leave evidence image:', cleanupError.message);
        }
      }
      setDriverLeaveError(error.message);
    } finally {
      setDriverLeaveBusy(false);
    }
  };

  const handleReviewLeaveRequest = async (request, status) => {
    if (!supabase || userData.profile?.role !== 'admin') {
      setLeaveReviewError('Only an Admin can review personal leave requests.');
      return;
    }

    setLeaveReviewBusyId(request.id);
    setLeaveReviewError('');
    const reviewedAt = new Date().toISOString();
    const { data, error } = await supabase
      .from('personal_leave_requests')
      .update({
        status,
        reviewed_by: userData.profile.id,
        reviewed_at: reviewedAt
      })
      .eq('id', request.id)
      .eq('status', 'pending')
      .select('*')
      .maybeSingle();

    if (error || !data) {
      setLeaveReviewError(error
        ? `Could not update the leave request: ${error.message}`
        : 'This request is no longer pending. Refresh the list and try again.');
      setLeaveReviewBusyId('');
      return;
    }

    setUserData((current) => ({
      ...current,
      leaveRequests: current.leaveRequests.map((item) => (
        item.id === request.id ? { ...item, ...data } : item
      ))
    }));
    setLeaveReviewBusyId('');
  };

  const handleMarkAdminTicketRequestsSeen = (ticketIds) => {
    const profileId = userData.profile?.id;
    if (!profileId || !ticketIds.length) return;

    const nextState = {
      ...adminSeenTicketRequestsByProfile,
      [profileId]: [...new Set([
        ...(adminSeenTicketRequestsByProfile[profileId] || []),
        ...ticketIds
      ])]
    };
    setAdminSeenTicketRequestsByProfile(nextState);
    try {
      localStorage.setItem(adminSeenTicketRequestsStorageKey, JSON.stringify(nextState));
    } catch (error) {
      console.error('Could not save seen trip ticket requests.', error);
    }
  };

  const handleCloseAdminProfile = () => {
    if (adminProfileBusy || adminPasswordBusy) return;
    setIsAdminProfileModalOpen(false);
    setAdminPasswordDraft({ ...emptyAdminPasswordDraft });
    setNamedPhoneDraft({ name: '', phoneNumber: '' });
    setEditingNamedPhoneId(null);
    setAdminProfileError('');
    setAdminPasswordError('');
  };

  const persistNamedPhoneNumbers = async (namedPhoneNumbers, successMessage) => {
    if (!supabase || userData.profile?.role !== 'admin') {
      throw new Error('Only a signed-in Admin can update emergency contacts.');
    }

    const normalizedNumbers = namedPhoneNumbers.map((item) => ({
      id: item.id,
      name: item.name.trim(),
      phoneNumber: String(item.phoneNumber).startsWith('+63')
        ? String(item.phoneNumber)
        : `+63${normalizePhilippineMobileNumber(item.phoneNumber)}`
    }));

    let { error } = await supabase.rpc('admin_save_named_phone_numbers', {
      p_phone_numbers: normalizedNumbers
    });

    if (error?.message?.includes('named_phone_numbers') && error.message.includes('does not exist')) {
      try {
        localStorage.setItem(namedPhoneNumbersStorageKey, JSON.stringify(normalizedNumbers));
      } catch (storageError) {
        throw new Error(`Could not save named phone numbers locally: ${storageError.message}`);
      }
      throw new Error('Named phone numbers need the latest database migration. Run the migration, then add the number again.');
    }
    if (error) throw new Error(`Could not save named phone numbers: ${error.message}`);

    try {
      localStorage.setItem(namedPhoneNumbersStorageKey, JSON.stringify(normalizedNumbers));
    } catch (error) {
      console.error('Could not cache named phone numbers locally.', error);
    }

    setAdminProfileDraft((current) => ({ ...current, namedPhoneNumbers: normalizedNumbers }));
    setUserData((current) => ({
      ...current,
      profile: current.profile
        ? { ...current.profile, named_phone_numbers: normalizedNumbers }
        : current.profile,
      adminEmergencyNamedContacts: normalizedNumbers
    }));
    setAdminProfileSuccess(successMessage);
    setAdminProfileError('');
    setRefreshKey((key) => key + 1);
  };

  const handleUpdateAdminProfile = async (event) => {
    event.preventDefault();
    setAdminProfileError('');
    setAdminProfileSuccess('');
    setAdminProfileBusy(true);

    try {
      if (!supabase || userData.profile?.role !== 'admin') {
        throw new Error('Only a signed-in Admin can update this profile.');
      }

      const fullName = adminProfileDraft.fullName.trim();
      const mobileNumber = adminProfileDraft.phoneNumber.trim();
      if (!fullName) throw new Error('Enter your name.');
      if (fullName.length > 120) throw new Error('Your name must be 120 characters or fewer.');
      if (mobileNumber && !/^9\d{9}$/.test(mobileNumber)) {
        throw new Error('Enter a 10-digit mobile number without the leading 0.');
      }
      const phoneNumber = mobileNumber ? `+63${mobileNumber}` : '';
      const namedPhoneNumbers = adminProfileDraft.namedPhoneNumbers.map((item) => ({
        id: item.id,
        name: item.name.trim(),
        phoneNumber: `+63${item.phoneNumber}`
      }));

      let profileUpdate = supabase
        .from('profiles')
        .update({
          full_name: fullName,
          phone_number: phoneNumber || null
        })
        .eq('id', userData.profile.id)
        .select('id')
        .maybeSingle();
      let { data, error } = await profileUpdate;
      let usedLocalNamedPhoneFallback = false;
      if (error?.message?.includes('named_phone_numbers') && error.message.includes('does not exist')) {
        ({ data, error } = await supabase
          .from('profiles')
          .update({
            full_name: fullName,
            phone_number: phoneNumber || null
          })
          .eq('id', userData.profile.id)
          .select('id')
          .maybeSingle());
        if (!error) {
          usedLocalNamedPhoneFallback = true;
          try {
            localStorage.setItem(namedPhoneNumbersStorageKey, JSON.stringify(namedPhoneNumbers));
          } catch (storageError) {
            throw new Error(`Could not save named phone numbers locally: ${storageError.message}`);
          }
        }
      }
      if (error) throw new Error(`Could not save profile details: ${error.message}`);
      if (!data) throw new Error('Could not find your Admin profile to update.');

      setUserData((current) => ({
        ...current,
        profile: current.profile
          ? {
            ...current.profile,
            full_name: fullName,
            phone_number: phoneNumber || null,
            named_phone_numbers: namedPhoneNumbers
          }
          : current.profile,
        adminEmergencyContactNumber: phoneNumber || null,
        adminEmergencyNamedContacts: namedPhoneNumbers
      }));
      setAdminProfileSuccess(
        usedLocalNamedPhoneFallback
          ? 'Profile saved. Named numbers are active on this browser until the database migration is applied.'
          : 'Profile details saved.'
      );
      setRefreshKey((key) => key + 1);
    } catch (error) {
      setAdminProfileError(error.message);
    } finally {
      setAdminProfileBusy(false);
    }
  };

  const handleChangeAdminPassword = async (event) => {
    event.preventDefault();
    setAdminPasswordError('');
    setAdminPasswordSuccess('');
    setAdminPasswordBusy(true);

    try {
      if (!supabase || userData.profile?.role !== 'admin') {
        throw new Error('Only a signed-in Admin can change this password.');
      }

      const { currentPassword, newPassword, confirmPassword } = adminPasswordDraft;
      if (!isValidNewPassword(newPassword)) {
        throw new Error('Use 8 to 72 characters, including at least one letter, one number, and one special character.');
      }
      if (newPassword !== confirmPassword) throw new Error('The new passwords do not match.');
      if (newPassword === currentPassword) throw new Error('Choose a password different from your current one.');

      const { data: { user }, error: userError } = await supabase.auth.getUser();
      if (userError) throw new Error(`Could not verify your session: ${userError.message}`);
      if (!user?.email) throw new Error('The signed-in account has no password login available.');

      const { error: reauthError } = await supabase.auth.signInWithPassword({
        email: user.email,
        password: currentPassword
      });
      if (reauthError) throw new Error('The current password is incorrect.');

      const { error } = await supabase.auth.updateUser({ password: newPassword });
      if (error) throw new Error(`Could not change password: ${error.message}`);

      setAdminPasswordDraft({ ...emptyAdminPasswordDraft });
      setAdminPasswordSuccess('Password changed successfully.');
    } catch (error) {
      setAdminPasswordError(error.message);
    } finally {
      setAdminPasswordBusy(false);
    }
  };

  const handleMarkRemindersRead = async () => {
    if (!supabase || !userData.profile) return false;
    setNotificationError('');

    const { error } = await supabase
      .from('notifications')
      .update({ is_read: true })
      .eq('user_id', userData.profile.id)
      .eq('is_read', false);

    if (error) {
      setNotificationError(`Could not update reminders: ${error.message}`);
      return false;
    }

    setRefreshKey((key) => key + 1);
    return true;
  };

  const navigateUserPage = (page, acknowledgeNotifications = false) => {
    if (!userPageIds.has(page)) return;
    if (acknowledgeNotifications) {
      handleMarkRemindersRead().then((markedRead) => {
        if (!markedRead) setIsUserNotificationsOpen(true);
      });
    }
    const nextHash = `#${page}`;
    if (window.location.hash !== nextHash) window.history.pushState(null, '', nextHash);
    setActiveUserNav(page);
    setIsMobileNavigationOpen(false);
    setIsUserNotificationsOpen(false);
    window.scrollTo(0, 0);
  };

  const handleOpenBooking = () => {
    setEditingTicket(null);
    setBookingDraft({
      origin: '',
      destination: '',
      purpose: '',
      travelDate: '',
      departureTime: '',
      passengerCount: '1',
      passengerNames: ['']
    });
    setBookingError('');
    setBookingMessage('');
    setBookingLocationError('');
    setBookingLocationMessage('');
    setBookingMapVisible(false);
    setIsBookingOpen(true);
  };

  const handleOpenDateTimePicker = (event) => {
    const input = event.currentTarget.previousElementSibling;
    if (typeof input?.showPicker === 'function') {
      input.showPicker();
      return;
    }
    input?.click();
  };

  const handleOpenTicketEdit = (ticket) => {
    const defaultDepartureAt = getDefaultDepartureInput(
      ticket.travel_date,
      ticket.requested_departure_time || '09:00'
    );
    const passengerCount = Number(ticket.passenger_count) || 1;
    const passengerNames = Array.isArray(ticket.passenger_names)
      ? ticket.passenger_names
      : [];
    setViewingTicket(null);
    setTicketMapExpanded(false);
    setEditingTicket(ticket);
    setBookingDraft({
      origin: ticket.origin || '',
      destination: ticket.destination || '',
      purpose: ticket.purpose || '',
      travelDate: ticket.travel_date || '',
      departureTime: ticket.requested_departure_time?.slice(0, 5) || defaultDepartureAt.slice(11, 16),
      passengerCount: String(passengerCount),
      passengerNames: Array.from({ length: passengerCount }, (_, index) => (
        String(passengerNames[index] || '')
      ))
    });
    setBookingError('');
    setBookingMessage('');
    setBookingLocationError('');
    setBookingLocationMessage('');
    setBookingMapVisible(false);
    setIsBookingOpen(true);
  };

  const handleCloseBooking = () => {
    setIsBookingOpen(false);
    setEditingTicket(null);
    setBookingError('');
    setBookingLocationBusy(false);
    setBookingMapVisible(false);
  };

  const handleUseCurrentLocation = () => {
    setBookingLocationError('');
    setBookingLocationMessage('');

    if (!navigator.geolocation) {
      setBookingLocationError('This browser does not support location access.');
      return;
    }

    setBookingLocationBusy(true);
    navigator.geolocation.getCurrentPosition(
      async ({ coords }) => {
        try {
          const location = await reverseGeocodeLocation(coords.latitude, coords.longitude);
          setBookingDraft((current) => ({ ...current, origin: location }));
          setBookingLocationMessage('Current location name added as the pickup location.');
        } catch (error) {
          setBookingLocationError(`Could not find a name for your current location: ${error.message}`);
        } finally {
          setBookingLocationBusy(false);
        }
      },
      (error) => {
        const message = error.code === 1
          ? 'Location permission was denied. Allow location access and try again.'
          : error.code === 2
            ? 'The device could not determine its location.'
            : 'Location timed out. Please try again.';
        setBookingLocationError(message);
        setBookingLocationBusy(false);
      },
      { enableHighAccuracy: true, maximumAge: 60000, timeout: 15000 }
    );
  };

  const handlePreviewBookingMap = () => {
    const origin = bookingDraft.origin.trim();
    const destination = bookingDraft.destination.trim();
    if (!origin && !destination) {
      setBookingLocationError('Enter a pickup location or destination to preview the map.');
      return;
    }

    setBookingLocationError('');
    setBookingMapVisible(true);
  };

  const handleTicketRequest = async (event) => {
    event.preventDefault();
    setBookingError('');
    setBookingMessage('');
    setBookingBusy(true);
    const isResubmittingRejectedTicket = String(editingTicket?.status || '').toLowerCase() === 'rejected';

    try {
      if (!supabase) throw new Error('Supabase is not configured.');

      if (!bookingDraft.travelDate) {
        throw new Error('Choose a travel date from the calendar.');
      }
      if (!bookingDraft.departureTime) {
        throw new Error('Choose a departure time from the time picker.');
      }

      const requestedDeparture = new Date(`${bookingDraft.travelDate}T${bookingDraft.departureTime}:00`);
      if (Number.isNaN(requestedDeparture.getTime()) || requestedDeparture <= new Date()) {
        throw new Error('Choose a future departure date and time.');
      }

      const passengerCount = Number(bookingDraft.passengerCount);
      const passengerNames = Array.isArray(bookingDraft.passengerNames)
        ? bookingDraft.passengerNames.slice(0, passengerCount).map((name) => name.trim())
        : [];
      if (passengerNames.length !== passengerCount || passengerNames.some((name) => !name)) {
        throw new Error('Enter a name for each passenger.');
      }

      const requestValues = {
        p_origin: bookingDraft.origin.trim(),
        p_destination: bookingDraft.destination.trim(),
        p_travel_date: bookingDraft.travelDate,
        p_departure_time: bookingDraft.departureTime,
        p_passenger_count: passengerCount,
        p_purpose: bookingDraft.purpose.trim(),
        p_passenger_names: passengerNames
      };
      const { error } = editingTicket
        ? await supabase.rpc('user_update_pending_ticket', {
          p_ticket_id: editingTicket.id,
          ...requestValues
        })
        : await supabase.rpc('request_trip_ticket', requestValues);
      if (error) throw error;

      setIsBookingOpen(false);
      setEditingTicket(null);
      setBookingDraft({
        origin: '',
        destination: '',
        purpose: '',
        travelDate: '',
        departureTime: '',
        passengerCount: '1',
        passengerNames: ['']
      });
      setBookingLocationError('');
      setBookingLocationMessage('');
      setBookingMapVisible(false);
      setBookingMessage(isResubmittingRejectedTicket
        ? 'Request resubmitted for Admin review.'
        : editingTicket
          ? 'Pending ticket updated.'
          : 'Request submitted. A booking reminder has been added to your notifications.');
      setRefreshKey((key) => key + 1);
    } catch (error) {
      setBookingError(error.message);
    } finally {
      setBookingBusy(false);
    }
  };

  const handleOpenAssignment = (ticket) => {
    const departureAt = getDefaultDepartureInput(ticket.travel_date, ticket.requested_departure_time);
    const availableDrivers = getAvailableDriversForDate(
      userData.drivers,
      userData.schedules,
      departureAt.slice(0, 10),
      null,
      userData.leaveRequests
    );
    const availableVehicles = getAvailableVehiclesForDate(
      userData.vehicles,
      userData.schedules,
      departureAt.slice(0, 10)
    );
    setWorkflowError('');
    setAssignmentTicket(ticket);
    setAssignmentDraft({
      driverId: availableDrivers[0]?.id || '',
      vehicleId: availableVehicles[0]?.id || '',
      departureAt
    });
  };

  const handleOpenTicketRejection = (ticket) => {
    setWorkflowError('');
    setRejectionReason('');
    setRejectionTicket(ticket);
  };

  const handleDownloadSchedule = () => {
    if (!scheduleExportDate) {
      setScheduleDownloadMessage('Choose a date before downloading.');
      return;
    }

    const trips = userData.schedules
      .filter((trip) => getScheduleDateKey(trip) === scheduleExportDate)
      .sort((left, right) => (
        new Date(left.departure_at || left.scheduled_date || 0)
        - new Date(right.departure_at || right.scheduled_date || 0)
      ));

    if (!trips.length) {
      setScheduleDownloadMessage(`No trips are scheduled for ${formatDate(scheduleExportDate)}.`);
      return;
    }

    const rows = [
      ['Trip ID', 'Route', 'Driver', 'Vehicle', 'Departure date', 'Departure time', 'Status'],
      ...trips.map((trip) => [
        trip.id,
        getRoute(trip),
        trip.driver_name,
        trip.vehicle_plate_number,
        getScheduleDateKey(trip),
        formatTime(trip.departure_at),
        getTripStatusLabel(trip.status)
      ])
    ];
    const csv = rows.map((row) => row.map(escapeCsvCell).join(',')).join('\r\n');
    const blob = new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8' });
    const downloadUrl = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = downloadUrl;
    link.download = `trip-schedule-${scheduleExportDate}.csv`;
    document.body.append(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(downloadUrl), 1000);
    setScheduleDownloadMessage(
      `Downloaded ${trips.length} trip${trips.length === 1 ? '' : 's'} for ${formatDate(scheduleExportDate)}.`
    );
  };

  const handleCloseTicketRejection = () => {
    if (workflowBusy) return;
    setRejectionTicket(null);
    setRejectionReason('');
    setWorkflowError('');
  };

  const handleViewTicket = (ticket) => {
    setScheduleDayDetail(null);
    setTicketMapExpanded(false);
    setEditingTicketDetailsId(null);
    setTicketDetailsTravelDateDraft('');
    setTicketDetailsPassengerCountDraft('');
    setTicketDetailsPassengerNamesDraft([]);
    setTicketDetailsEditError('');
    setTicketDetailsEditMessage('');
    setEditingTicketRequesterId('');
    setSelectedRequesterUserIdDraft('');
    setRequesterAssignmentError('');
    setRequesterAssignmentMessage('');
    setViewingTicket(ticket);
  };

  const handleOpenRequesterAssignment = (ticketId, requesterProfile) => {
    setRequesterAssignmentError('');
    setRequesterAssignmentMessage('');
    setSelectedRequesterUserIdDraft(
      requesterProfile?.role === 'user' ? requesterProfile.id : ''
    );
    setEditingTicketRequesterId(ticketId);
  };

  const handleCancelRequesterAssignment = () => {
    if (requesterAssignmentBusy) return;
    setEditingTicketRequesterId('');
    setSelectedRequesterUserIdDraft('');
    setRequesterAssignmentError('');
  };

  const handleSaveRequesterAssignment = async (event, ticketId) => {
    event.preventDefault();
    setRequesterAssignmentError('');
    const requesterProfile = userData.profiles.find((profile) => (
      profile.id === selectedRequesterUserIdDraft && profile.role === 'user'
    ));
    if (!requesterProfile) {
      setRequesterAssignmentError('Choose a registered User account.');
      return;
    }

    setRequesterAssignmentBusy(true);
    try {
      if (!supabase || userData.profile?.role !== 'admin') {
        throw new Error('Only an Admin can reassign a trip requester.');
      }

      const { error } = await supabase.rpc('admin_reassign_ticket_requester', {
        p_ticket_id: ticketId,
        p_requester_id: requesterProfile.id
      });
      if (error) throw new Error(await getFunctionErrorMessage(error));

      setUserData((current) => ({
        ...current,
        tickets: current.tickets.map((ticket) => (
          ticket.id === ticketId
            ? { ...ticket, user_id: requesterProfile.id }
            : ticket
        )),
        schedules: current.schedules.map((schedule) => (
          schedule.ticket_id === ticketId
            ? { ...schedule, requester_id: requesterProfile.id }
            : schedule
        ))
      }));
      setEditingTicketRequesterId('');
      setSelectedRequesterUserIdDraft('');
      setRequesterAssignmentMessage('Trip requester reassigned.');
      setRefreshKey((key) => key + 1);
    } catch (error) {
      setRequesterAssignmentError(error.message);
    } finally {
      setRequesterAssignmentBusy(false);
    }
  };

  const handleOpenTicketDetailsEdit = (ticketId, travelDate, passengerCount, currentNames) => {
    const nameCount = Number(passengerCount);
    setTicketDetailsEditError('');
    setTicketDetailsEditMessage('');
    setTicketDetailsTravelDateDraft(travelDate);
    setTicketDetailsPassengerCountDraft(String(nameCount));
    setTicketDetailsPassengerNamesDraft(
      Array.from({ length: nameCount }, (_, index) => currentNames[index] || '')
    );
    setEditingTicketDetailsId(ticketId);
  };

  const handleTicketDetailsPassengerCountChange = (value) => {
    setTicketDetailsPassengerCountDraft(value);
    const count = Number(value);
    if (Number.isInteger(count) && count > 0 && count <= 100) {
      setTicketDetailsPassengerNamesDraft((current) => (
        Array.from({ length: count }, (_, index) => current[index] || '')
      ));
    }
  };

  const handleCancelTicketDetailsEdit = () => {
    if (ticketDetailsEditBusy) return;
    setEditingTicketDetailsId(null);
    setTicketDetailsTravelDateDraft('');
    setTicketDetailsPassengerCountDraft('');
    setTicketDetailsPassengerNamesDraft([]);
    setTicketDetailsEditError('');
  };

  const handleSaveScheduledTicketDetails = async (event, ticketId, currentDepartureAt) => {
    event.preventDefault();
    setTicketDetailsEditError('');
    const passengerCount = Number(ticketDetailsPassengerCountDraft);
    const names = ticketDetailsPassengerNamesDraft
      .slice(0, passengerCount)
      .map((name) => name.trim());
    const todayDate = localDateToDateKey(new Date());
    if (!ticketDetailsTravelDateDraft || ticketDetailsTravelDateDraft < todayDate) {
      setTicketDetailsEditError('Choose a travel date that is today or later.');
      return;
    }
    if (
      !Number.isInteger(passengerCount)
      || passengerCount < 1
      || passengerCount > 100
      || names.length !== passengerCount
      || names.some((name) => !name || name.length > 100)
    ) {
      setTicketDetailsEditError('Enter a name of 100 characters or fewer for every passenger.');
      return;
    }

    setTicketDetailsEditBusy(true);
    try {
      if (!supabase || userData.profile?.role !== 'admin') {
        throw new Error('Only an Admin can edit scheduled trip details.');
      }

      const { error } = await supabase.rpc('admin_update_scheduled_ticket_details', {
        p_ticket_id: ticketId,
        p_scheduled_date: ticketDetailsTravelDateDraft,
        p_passenger_count: passengerCount,
        p_passenger_names: names
      });
      if (error) throw new Error(await getFunctionErrorMessage(error));

      const previousDeparture = currentDepartureAt ? new Date(currentDepartureAt) : null;
      const previousDepartureTime = previousDeparture && !Number.isNaN(previousDeparture.getTime())
        ? `${String(previousDeparture.getHours()).padStart(2, '0')}:${String(previousDeparture.getMinutes()).padStart(2, '0')}:${String(previousDeparture.getSeconds()).padStart(2, '0')}`
        : '';
      const updatedDepartureAt = previousDepartureTime
        ? new Date(`${ticketDetailsTravelDateDraft}T${previousDepartureTime}`).toISOString()
        : currentDepartureAt;

      setUserData((current) => ({
        ...current,
        tickets: current.tickets.map((ticket) => (
          ticket.id === ticketId
            ? {
              ...ticket,
              travel_date: ticketDetailsTravelDateDraft,
              passenger_count: passengerCount,
              passenger_names: names
            }
            : ticket
        )),
        schedules: current.schedules.map((trip) => (
          trip.ticket_id === ticketId
            ? {
              ...trip,
              scheduled_date: ticketDetailsTravelDateDraft,
              departure_at: updatedDepartureAt,
              passenger_count: passengerCount,
              passenger_names: names
            }
            : trip
        ))
      }));
      setEditingTicketDetailsId(null);
      setTicketDetailsTravelDateDraft('');
      setTicketDetailsPassengerCountDraft('');
      setTicketDetailsPassengerNamesDraft([]);
      setTicketDetailsEditMessage('Trip details updated.');
      setRefreshKey((key) => key + 1);
    } catch (error) {
      setTicketDetailsEditError(error.message);
    } finally {
      setTicketDetailsEditBusy(false);
    }
  };

  const handleShowTripTicket = (ticket) => {
    setScheduleDayDetail(null);
    setViewingTicket(null);
    setTicketMapExpanded(false);
    setTripTicket(ticket);
  };

  const handleCloseTripTicket = () => {
    setTripTicket(null);
  };

  const handleCloseTicketDetails = () => {
    if (ticketDetailsEditBusy || requesterAssignmentBusy) return;
    setViewingTicket(null);
    setTicketMapExpanded(false);
    setEditingTicketDetailsId(null);
    setTicketDetailsEditError('');
    setTicketDetailsEditMessage('');
    setEditingTicketRequesterId('');
    setSelectedRequesterUserIdDraft('');
    setRequesterAssignmentError('');
    setRequesterAssignmentMessage('');
  };

  const handleOpenScheduleEdit = (trip) => {
    setScheduleEditError('');
    setScheduleEditDraft({ driverId: trip.driver_id || '' });
    setEditingSchedule(trip);
  };

  const handleCloseScheduleEdit = () => {
    if (scheduleEditBusy) return;
    setEditingSchedule(null);
    setScheduleEditError('');
  };

  const handleReassignScheduledDriver = async (event) => {
    event.preventDefault();
    setScheduleEditError('');
    setScheduleEditBusy(true);

    try {
      if (!supabase || !editingSchedule) {
        throw new Error('The scheduled trip is unavailable.');
      }

      if (!scheduleEditDraft.driverId) {
        throw new Error('Select a Driver account.');
      }
      if (!getAvailableDriversForDate(
        userData.drivers,
        userData.schedules,
        editingSchedule.scheduled_date,
        editingSchedule.id,
        userData.leaveRequests
      ).some((driver) => driver.id === scheduleEditDraft.driverId)) {
        throw new Error('That Driver is unavailable on the selected date because of another trip or leave request.');
      }

      const { error } = await supabase.rpc('admin_reassign_scheduled_driver', {
        p_trip_schedule_id: editingSchedule.id,
        p_driver_id: scheduleEditDraft.driverId
      });
      if (error) throw new Error(await getFunctionErrorMessage(error));

      setEditingSchedule(null);
      setRefreshKey((key) => key + 1);
    } catch (error) {
      setScheduleEditError(error.message);
    } finally {
      setScheduleEditBusy(false);
    }
  };

  const handleAssignTicket = async (event) => {
    event.preventDefault();
    setWorkflowError('');
    setWorkflowBusy(true);

    try {
      if (!supabase || !assignmentTicket) throw new Error('The ticket assignment is unavailable.');
      const departureAt = new Date(assignmentDraft.departureAt);
      if (Number.isNaN(departureAt.getTime())) throw new Error('Choose a valid departure date and time.');
      const scheduledDate = assignmentDraft.departureAt.slice(0, 10);
      if (!assignmentDraft.driverId) throw new Error('Select an available Driver account.');
      if (!getAvailableDriversForDate(
        userData.drivers,
        userData.schedules,
        scheduledDate,
        null,
        userData.leaveRequests
      ).some((driver) => driver.id === assignmentDraft.driverId)) {
        throw new Error('That Driver is unavailable on the selected date because of another trip or leave request. Choose another Driver or date.');
      }
      const selectedVehicle = userData.vehicles.find(
        (vehicle) => vehicle.id === assignmentDraft.vehicleId
      );
      if (!selectedVehicle) throw new Error('Select an available vehicle.');
      if (selectedVehicle.status === 'under_maintenance') {
        throw new Error('This vehicle is under maintenance. Choose another vehicle.');
      }
      if (!getAvailableVehiclesForDate(
        userData.vehicles,
        userData.schedules,
        scheduledDate
      ).some((vehicle) => vehicle.id === selectedVehicle.id)) {
        throw new Error('The selected vehicle is no longer available. Choose another vehicle.');
      }

      const { data: newScheduleId, error } = await supabase.rpc('admin_approve_ticket', {
        p_ticket_id: assignmentTicket.id,
        p_driver_id: assignmentDraft.driverId,
        p_vehicle_id: assignmentDraft.vehicleId,
        p_scheduled_date: scheduledDate,
        p_departure_at: departureAt.toISOString()
      });
      if (error) throw error;

      if (newScheduleId) setHighlightedScheduleIds([newScheduleId]);
      setScheduleViewMode('calendar');
      setScheduleExportDate(scheduledDate);
      setAssignmentTicket(null);
      setRefreshKey((key) => key + 1);
    } catch (error) {
      setWorkflowError(error.message);
    } finally {
      setWorkflowBusy(false);
    }
  };

  const handleRejectTicket = async (event) => {
    event.preventDefault();
    setWorkflowError('');

    const reason = rejectionReason.trim();
    if (!reason) {
      setWorkflowError('Enter a reason before rejecting this request.');
      return;
    }

    setWorkflowBusy(true);

    try {
      if (!supabase || !rejectionTicket) throw new Error('The ticket rejection is unavailable.');
      const { error } = await supabase.rpc('admin_reject_ticket', {
        p_ticket_id: rejectionTicket.id,
        p_rejection_reason: reason
      });
      if (error) throw new Error(await getFunctionErrorMessage(error));
      setRejectionTicket(null);
      setRejectionReason('');
      setRefreshKey((key) => key + 1);
    } catch (error) {
      setWorkflowError(error.message);
    } finally {
      setWorkflowBusy(false);
    }
  };

  const handleGuardTripConfirmation = async (trip, eventType) => {
    setWorkflowError('');
    setWorkflowBusy(true);

    try {
      if (!supabase) throw new Error('Supabase is not configured.');
      const { error } = await supabase.rpc(
        eventType === 'departure'
          ? 'guard_confirm_trip_departure'
          : 'guard_confirm_trip_return',
        { p_trip_schedule_id: trip.id }
      );
      if (error) throw new Error(await getFunctionErrorMessage(error));
      setRefreshKey((key) => key + 1);
    } catch (error) {
      setWorkflowError(error.message);
    } finally {
      setWorkflowBusy(false);
    }
  };

  const handleMaintenanceFixed = async () => {
    setMaintenanceError('');
    const trip = userData.profile?.role === 'driver'
      ? userData.schedules.find((item) => (
        item.driver_id === userData.profile.id
        && ['outbound', 'at_destination', 'returning', 'scheduled'].includes(item.status)
      ))
      : null;
    if (!trip?.vehicle_id) {
      setMaintenanceError('No vehicle is assigned to this trip.');
      return;
    }

    setMaintenanceBusy(true);
    try {
      if (!supabase) throw new Error('Supabase is not configured.');
      const { error } = await supabase.rpc('driver_resolve_vehicle_maintenance', {
        p_vehicle_id: trip.vehicle_id,
        p_trip_schedule_id: trip.id
      });
      if (error) throw error;
      setUserData((current) => ({
        ...current,
        vehicles: current.vehicles.map((vehicle) => (
          vehicle.id === trip.vehicle_id
            ? {
              ...vehicle,
              status: 'available',
              maintenance_reason: null,
              maintenance_note: null,
              maintenance_reported_at: null,
              maintenance_reported_by: null
            }
            : vehicle
        ))
      }));
      setLiveMaintenanceUpdateKey((key) => key + 1);
      setRefreshKey((key) => key + 1);
    } catch (error) {
      setMaintenanceError(error.message);
    } finally {
      setMaintenanceBusy(false);
    }
  };

  const handleReportVehicleMaintenance = async (event) => {
    event.preventDefault();
    setMaintenanceError('');

    const trip = userData.profile?.role === 'driver'
      ? userData.schedules.find((item) => (
        item.driver_id === userData.profile.id
        && ['outbound', 'at_destination', 'returning', 'scheduled'].includes(item.status)
      ))
      : null;
    if (!trip?.vehicle_id) {
      setMaintenanceError('No vehicle is assigned to this trip.');
      return;
    }

    const reason = maintenanceReason.trim();
    const note = maintenanceNote.trim();
    if (!reason) {
      setMaintenanceError('Select a maintenance reason.');
      return;
    }

    setMaintenanceBusy(true);
    try {
      if (!supabase) throw new Error('Supabase is not configured.');
      const { error } = await supabase.rpc('driver_report_vehicle_maintenance', {
        p_vehicle_id: trip.vehicle_id,
        p_trip_schedule_id: trip.id,
        p_reason: reason,
        p_note: note
      });
      if (error) throw error;
      setUserData((current) => ({
        ...current,
        vehicles: current.vehicles.map((vehicle) => (
          vehicle.id === trip.vehicle_id
            ? {
              ...vehicle,
              status: 'under_maintenance',
              maintenance_reason: reason,
              maintenance_note: note,
              maintenance_reported_at: new Date().toISOString(),
              maintenance_reported_by: current.profile?.id || null
            }
            : vehicle
        ))
      }));
      setLiveMaintenanceUpdateKey((key) => key + 1);
      setIsMaintenanceModalOpen(false);
      setMaintenanceNote('');
      setMaintenanceReason('Flat tire');
      setRefreshKey((key) => key + 1);
    } catch (error) {
      setMaintenanceError(error.message);
    } finally {
      setMaintenanceBusy(false);
    }
  };

  const handleDriverTripStatus = async (trip, newStatus) => {
    setWorkflowError('');
    setWorkflowBusy(true);

    try {
      if (!supabase) throw new Error('Supabase is not configured.');
      const { error } = await supabase.rpc('driver_update_trip_status', {
        p_trip_schedule_id: trip.id,
        p_new_status: newStatus
      });
      if (error) throw error;
      setRefreshKey((key) => key + 1);

      if (newStatus === 'outbound' && navigator.geolocation) {
        navigator.geolocation.getCurrentPosition(
          async (position) => {
            const location = {
              trip_schedule_id: trip.id,
              latitude: position.coords.latitude,
              longitude: position.coords.longitude,
              accuracy_meters: Number.isFinite(position.coords.accuracy)
                ? position.coords.accuracy
                : null,
              recorded_at: new Date().toISOString()
            };
            try {
              const { data: insertedLocation, error: locationError } = await supabase
                .from('vehicle_locations')
                .insert(location)
                .select('id')
                .single();
              if (locationError) throw locationError;
              setUserData((current) => ({
                ...current,
                locations: mergeVehicleLocation(current.locations, {
                  ...location,
                  id: insertedLocation.id
                })
              }));
              setRefreshKey((key) => key + 1);
            } catch (locationWriteError) {
              setLocationError(`Could not share the starting location: ${locationWriteError.message}`);
            }
          },
          (positionError) => {
            setLocationError(
              positionError.code === 1
                ? 'Location permission was denied. Allow location access to share this trip.'
                : 'Could not read the starting location. Live location sharing will keep retrying.'
            );
          },
          {
            enableHighAccuracy: true,
            maximumAge: 0,
            timeout: 15000
          }
        );
      }
    } catch (error) {
      setWorkflowError(error.message);
    } finally {
      setWorkflowBusy(false);
    }
  };

  const handleSaveVehicle = async (event) => {
    event.preventDefault();
    setVehicleError('');
    setVehicleBusy(true);

    try {
      if (!supabase) throw new Error('Supabase is not configured.');
      const vehicleValues = {
        plate_number: vehicleDraft.plateNumber.trim().toUpperCase(),
        model: vehicleDraft.model.trim().toUpperCase(),
        vehicle_type: vehicleDraft.vehicleType.trim().toUpperCase() || 'Vehicle'
      };
      const { data, error } = editingVehicle
        ? await supabase.from('vehicles').update(vehicleValues).eq('id', editingVehicle.id).select('id').single()
        : await supabase.from('vehicles').insert({ ...vehicleValues, status: 'available' }).select('id').single();
      if (error) throw error;
      if (!editingVehicle && !data?.id) throw new Error('The new vehicle could not be identified.');
      if (!editingVehicle) setHighlightedVehicleId(data.id);

      setVehicleDraft({ plateNumber: '', model: '', vehicleType: '' });
      setEditingVehicle(null);
      setRefreshKey((key) => key + 1);
    } catch (error) {
      setVehicleError(error.message);
    } finally {
      setVehicleBusy(false);
    }
  };

  const handleEditVehicle = (vehicle) => {
    setVehicleError('');
    setEditingVehicle(vehicle);
    setVehicleDraft({
      plateNumber: vehicle.plate_number.toUpperCase(),
      model: vehicle.model.toUpperCase(),
      vehicleType: vehicle.vehicle_type.toUpperCase()
    });
  };

  const handleCancelVehicleEdit = () => {
    setEditingVehicle(null);
    setVehicleDraft({ plateNumber: '', model: '', vehicleType: '' });
    setVehicleError('');
  };

  const handleDeleteVehicle = async (vehicle) => {
    if (!window.confirm(`Delete vehicle ${vehicle.plate_number}? This cannot be undone.`)) return;

    setVehicleError('');
    setVehicleBusy(true);
    try {
      if (!supabase) throw new Error('Supabase is not configured.');
      const { data, error } = await supabase
        .from('vehicles')
        .delete()
        .eq('id', vehicle.id)
        .select('id')
        .maybeSingle();
      if (error?.code === '23503') {
        throw new Error('This vehicle is assigned to a trip and cannot be deleted.');
      }
      if (error) throw error;
      if (!data) throw new Error('This vehicle could not be found or deleted.');

      if (editingVehicle?.id === vehicle.id) handleCancelVehicleEdit();
      setRefreshKey((key) => key + 1);
    } catch (error) {
      setVehicleError(error.message);
    } finally {
      setVehicleBusy(false);
    }
  };

  const handleToggleVehicleMaintenance = async (vehicle) => {
    setVehicleError('');
    setVehicleBusy(true);
    const nextStatus = vehicle.status === 'under_maintenance' ? 'available' : 'under_maintenance';
    const vehicleUpdates = {
      status: nextStatus,
      updated_at: new Date().toISOString(),
      ...(nextStatus === 'available'
        ? {
          maintenance_reason: null,
          maintenance_note: null,
          maintenance_reported_at: null,
          maintenance_reported_by: null
        }
        : {})
    };

    try {
      if (!supabase) throw new Error('Supabase is not configured.');
      const { data, error } = await supabase
        .from('vehicles')
        .update(vehicleUpdates)
        .eq('id', vehicle.id)
        .eq('status', vehicle.status)
        .select('id')
        .maybeSingle();
      if (error) throw error;
      if (!data) throw new Error('The vehicle status changed. Refresh and try again.');

      setUserData((current) => ({
        ...current,
        vehicles: current.vehicles.map((item) => (
          item.id === vehicle.id ? { ...item, ...vehicleUpdates } : item
        ))
      }));
      setLiveMaintenanceUpdateKey((key) => key + 1);
      setRefreshKey((key) => key + 1);
    } catch (error) {
      setVehicleError(`Could not update ${vehicle.plate_number}: ${error.message}`);
    } finally {
      setVehicleBusy(false);
    }
  };

  const handleEmergencyVehicleMaintenance = async (vehicle) => {
    if (vehicle.status === 'under_maintenance') return;
    if (!window.confirm(
      `Mark ${vehicle.plate_number} under emergency maintenance? The existing trip assignment will remain unchanged.`
    )) return;

    setAssignedVehicleMaintenanceError('');
    setAssignedVehicleMaintenanceBusyId(vehicle.id);
    const reportedAt = new Date().toISOString();
    const vehicleUpdates = {
      status: 'under_maintenance',
      maintenance_reason: 'Emergency maintenance',
      maintenance_note: null,
      maintenance_reported_at: reportedAt,
      maintenance_reported_by: userData.profile?.id || null,
      updated_at: reportedAt
    };

    try {
      if (!supabase) throw new Error('Supabase is not configured.');
      const { data, error } = await supabase
        .from('vehicles')
        .update(vehicleUpdates)
        .eq('id', vehicle.id)
        .eq('status', vehicle.status)
        .select('id')
        .maybeSingle();
      if (error) throw error;
      if (!data) throw new Error('The vehicle status changed. Refresh and try again.');

      setUserData((current) => ({
        ...current,
        vehicles: current.vehicles.map((item) => (
          item.id === vehicle.id ? { ...item, ...vehicleUpdates } : item
        ))
      }));
      setLiveMaintenanceUpdateKey((key) => key + 1);
      setRefreshKey((key) => key + 1);
    } catch (error) {
      setAssignedVehicleMaintenanceError(error.message);
    } finally {
      setAssignedVehicleMaintenanceBusyId(null);
    }
  };

  const handleCreateAccount = async (event) => {
    event.preventDefault();
    setAccountError('');
    setAccountSuccess('');
    const registrationRequestId = accountDraft.registrationRequestId;
    if (!isValidNewPassword(accountDraft.password)) {
      setAccountError('Use 8 to 72 characters, including at least one letter, one number, and one special character.');
      return;
    }
    if (accountDraft.role !== 'admin' && !isValidPhoneNumber(accountDraft.phoneNumber)) {
      setAccountError('Enter a valid phone number with 7 to 15 digits.');
      return;
    }
    if (accountDraft.role === 'user' && accountDraft.departmentManual && isDuplicateManualDepartment) {
      setAccountError('That department already exists. Select it from the department list instead.');
      return;
    }
    setAccountBusy(true);

    try {
      if (!supabase) throw new Error('Supabase is not configured.');

      const data = await invokeManagedAccountAction({
        action: 'create',
        username: accountDraft.username.trim().toLowerCase(),
        password: accountDraft.password,
        role: accountDraft.role,
        phoneNumber: accountDraft.role === 'admin' ? null : accountDraft.phoneNumber.trim(),
        department: accountDraft.role === 'user'
          ? accountDraft.departmentManual
            ? accountDraft.customDepartment.trim()
            : accountDraft.department
          : null,
        departmentManual: accountDraft.role === 'user' && accountDraft.departmentManual,
        registrationRequestId: accountDraft.registrationRequestId || null,
        fullName: accountDraft.registrationFullName || ''
      });
      const account = data?.account;
      if (
        !account?.id
        || typeof account.username !== 'string'
        || !['user', 'driver', 'admin', 'guard'].includes(account.role)
      ) {
        throw new Error(data?.error || 'The account service returned an incomplete response. Check the account list before retrying.');
      }
      if (account.role !== 'admin' && !isValidPhoneNumber(account.phone_number || '')) {
        throw new Error(`The ${account.role} account "${account.username}" was created, but its phone number was not saved. Do not submit it again; the account service must be updated.`);
      }
      if (account.role === 'user' && !isAllowedUserDepartment(account.department)) {
        throw new Error(`The User account "${account.username}" was created, but its department details were not returned. Check the account list before retrying.`);
      }

      setCreatedAccounts((accounts) => [{
        id: account.id,
        auth_user_id: account.auth_user_id,
        username: account.username,
        login_identifier: account.login_identifier || account.username,
        email: account.email || '',
        employee_id: account.employee_id || '',
        role: account.role.charAt(0).toUpperCase() + account.role.slice(1),
        department: account.department || '',
        phone_number: account.phone_number || '',
        status: 'Active',
        can_manage: true
      }, ...accounts]);
      if (registrationRequestId) {
        setRegistrationRequests((requests) => requests.filter(
          (request) => request.id !== registrationRequestId
        ));
        setAccountRoleFilter(account.role);
        setAccountSearchQuery('');
        setHighlightedAccountId(account.id);
      }
      setAccountSuccess('Account created. Sign in with the account name and password.');
      setAccountCreatedNotice(`${account.role} account "${account.username}" is ready to use.`);
      setAccountDraft({ ...emptyAccountDraft });
      setIsAccountModalOpen(false);
      setRefreshKey((key) => key + 1);
    } catch (error) {
      setAccountError(error.message);
    } finally {
      setAccountBusy(false);
    }
  };

  const handleUpdateAccount = async (event) => {
    event.preventDefault();
    setAccountError('');
    setAccountSuccess('');

    if (!editingAccount) return;
    if (!isValidPhoneNumber(accountEditDraft.phoneNumber)) {
      setAccountError('Enter a valid phone number with 7 to 15 digits.');
      return;
    }
    if (
      accountEditDraft.role === 'user'
      && !isAllowedUserDepartment(accountEditDraft.department)
    ) {
      setAccountError('Choose a listed department or enter a valid custom department in uppercase.');
      return;
    }
    if (accountEditDraft.password && !isValidNewPassword(accountEditDraft.password)) {
      setAccountError('Use 8 to 72 characters, including at least one letter, one number, and one special character.');
      return;
    }
    if (
      accountEditDraft.password
      && accountEditDraft.password !== accountEditDraft.confirmPassword
    ) {
      setAccountError('The passwords do not match.');
      return;
    }

    setAccountBusy(true);
    try {
      if (!supabase) throw new Error('Supabase is not configured.');

      const data = await invokeManagedAccountAction({
        action: 'update',
        accountId: editingAccount.id,
        loginIdentifier: accountEditDraft.loginIdentifier.trim(),
        fullName: accountEditDraft.fullName.trim(),
        role: accountEditDraft.role,
        phoneNumber: accountEditDraft.phoneNumber.trim(),
        department: accountEditDraft.role === 'user' ? accountEditDraft.department.trim() : '',
        password: accountEditDraft.password
      });
      const account = data?.account;
      if (!account?.id || !account.username || !['user', 'driver', 'guard'].includes(account.role)) {
        throw new Error(data?.error || 'The account service returned an incomplete update response.');
      }

      setCreatedAccounts((accounts) => accounts.map((item) => (
        item.id === account.id || item.auth_user_id === account.auth_user_id
          ? {
            ...item,
            ...account,
            role: account.role.charAt(0).toUpperCase() + account.role.slice(1),
            status: 'Active'
          }
          : item
      )));
      setEditingAccount(null);
      setAccountEditDraft({ ...emptyAccountEditDraft });
      setAccountSuccess(`Account "${account.username}" was updated.`);
      setRefreshKey((key) => key + 1);
    } catch (error) {
      setAccountError(error.message);
    } finally {
      setAccountBusy(false);
    }
  };

  const handleResetManagedAccountPassword = async (event) => {
    event.preventDefault();
    if (!passwordResetAccount) return;
    setAccountError('');

    if (!isValidNewPassword(accountPasswordDraft.password)) {
      setAccountError('Use 8 to 72 characters, including at least one letter, one number, and one special character.');
      return;
    }
    if (accountPasswordDraft.password !== accountPasswordDraft.confirmPassword) {
      setAccountError('The passwords do not match.');
      return;
    }

    setAccountBusy(true);
    try {
      if (!supabase) throw new Error('Supabase is not configured.');

      const data = await invokeManagedAccountAction({
        action: 'reset-password',
        accountId: passwordResetAccount.id,
        password: accountPasswordDraft.password
      });
      if (!data?.success) throw new Error(data?.error || 'The password could not be reset.');

      setPasswordResetAccount(null);
      setAccountPasswordDraft({ ...emptyAccountPasswordDraft });
      setAccountSuccess(`Password reset for ${passwordResetAccount.username}. Share the new password securely.`);
    } catch (error) {
      setAccountError(error.message);
    } finally {
      setAccountBusy(false);
    }
  };

  const handleDeleteManagedAccount = async (account) => {
    const role = String(account.role || '').toLowerCase();
    if (!['user', 'driver', 'guard'].includes(role)) return;
    if (!window.confirm(
      `Delete the ${role} account "${account.username}"? This permanently deletes linked tickets, trips, trip-status logs, and location history. This cannot be undone.`
    )) return;

    setAccountListError('');
    setAccountSuccess('');
    setAccountBusy(true);
    try {
      if (!supabase) throw new Error('Supabase is not configured.');

      const data = await invokeManagedAccountAction({ action: 'delete', accountId: account.id });
      if (!data?.deleted) throw new Error(data?.error || 'The account could not be deleted.');

      setCreatedAccounts((accounts) => accounts.filter((item) => item.id !== account.id));
      setAccountSuccess(`${account.username} was deleted.`);
      setRefreshKey((key) => key + 1);
    } catch (error) {
      setAccountListError(error.message);
    } finally {
      setAccountBusy(false);
    }
  };

  const closeRegistrationCamera = () => {
    registrationCameraStreamRef.current?.getTracks().forEach((track) => track.stop());
    registrationCameraStreamRef.current = null;
    setRegistrationCameraOpen(false);
    setRegistrationCameraReady(false);
  };

  const handleOpenRegistrationCamera = async () => {
    setRegistrationCameraError('');
    setRegistrationCameraReady(false);
    if (!navigator.mediaDevices?.getUserMedia) {
      setRegistrationCameraError('Camera access is unavailable in this browser. Use Upload image instead.');
      registrationFileInputRef.current?.click();
      return;
    }

    try {
      registrationCameraStreamRef.current = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: {
          facingMode: { ideal: 'environment' },
          aspectRatio: { ideal: 3 / 4 },
          width: { ideal: 1080 },
          height: { ideal: 1440 }
        }
      });
      setRegistrationCameraOpen(true);
    } catch (error) {
      const message = error.name === 'NotAllowedError' || error.name === 'PermissionDeniedError'
        ? 'Camera permission was denied. Allow camera access in your browser settings, then try again.'
        : error.name === 'NotFoundError' || error.name === 'DevicesNotFoundError'
          ? 'No camera was found. Use Upload image to select a photo instead.'
          : error.name === 'NotReadableError' || error.name === 'TrackStartError'
            ? 'The camera is already in use by another app. Close it and try again.'
            : `Could not open the camera: ${error.message || 'An unknown camera error occurred.'}`;
      setRegistrationCameraError(message);
    }
  };

  const handleCaptureRegistrationPhoto = async () => {
    const video = registrationCameraVideoRef.current;
    if (!video || !video.videoWidth || !video.videoHeight) {
      setRegistrationCameraError('Wait for the camera preview before taking the photo.');
      return;
    }

    const scale = Math.min(1, 1920 / Math.max(video.videoWidth, video.videoHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(video.videoWidth * scale);
    canvas.height = Math.round(video.videoHeight * scale);
    const context = canvas.getContext('2d');
    if (!context) {
      setRegistrationCameraError('Could not prepare the camera image. Please try again.');
      return;
    }

    context.drawImage(video, 0, 0, canvas.width, canvas.height);
    let imageBlob = null;
    for (const quality of [0.9, 0.82, 0.74, 0.66]) {
      imageBlob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality));
      if (imageBlob && imageBlob.size <= 5 * 1024 * 1024) break;
    }
    if (!imageBlob) {
      setRegistrationCameraError('Could not create the photo. Please try again.');
      return;
    }
    if (imageBlob.size > 5 * 1024 * 1024) {
      setRegistrationCameraError('This photo is larger than 5 MB. Move closer and try again.');
      return;
    }

    const photo = new File([imageBlob], `ptv-id-${Date.now()}.jpg`, {
      type: 'image/jpeg',
      lastModified: Date.now()
    });
    setRegistrationDraft((draft) => ({ ...draft, idPhoto: photo }));
    setRegistrationError('');
    closeRegistrationCamera();
  };

  const handleRegistrationSubmit = async (event) => {
    event.preventDefault();
    setRegistrationError('');

    if (!registrationDraft.idPhoto) {
      setRegistrationError('Take or upload a clear photo of your PTV ID.');
      return;
    }
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(registrationDraft.idPhoto.type)) {
      setRegistrationError('Upload a JPEG, PNG, or WebP image of your PTV ID.');
      return;
    }
    if (registrationDraft.idPhoto.size > 5 * 1024 * 1024) {
      setRegistrationError('ID photos must be 5 MB or smaller.');
      return;
    }

    setRegistrationBusy(true);
    try {
      if (!supabase) throw new Error('Supabase is not configured.');

      const formData = new FormData();
      formData.set('idPhoto', registrationDraft.idPhoto);
      formData.set('role', registrationDraft.role);

      const { data, error } = await supabase.functions.invoke('submit-registration', {
        body: formData
      });
      if (error) {
        const message = await getFunctionErrorMessage(error);
        if (error.name === 'FunctionsFetchError' || message.includes('Failed to send a request to the Edge Function')) {
          throw new Error('Could not reach the ID registration service. Your photo is still selected. Ask an Admin to check that the submit-registration function is deployed, then try again.');
        }
        throw new Error(message);
      }
      if (!data?.success) throw new Error(data?.error || 'Could not submit your ID photo for review.');

      setRegistrationDraft({ ...emptyRegistrationDraft });
      setRegistrationSubmitted(true);
      setAuthMode('submitted');
    } catch (error) {
      setRegistrationError(error.message);
    } finally {
      setRegistrationBusy(false);
    }
  };

  const handleReviewRegistrationRequest = async (request, decision, reviewDetails = emptyRegistrationReviewDraft) => {
    setAccountListError('');
    setAccountSuccess('');
    setRegistrationReviewError('');
    setAccountBusy(true);
    try {
      const data = await invokeManagedAccountAction({
        action: 'review-registration',
        requestId: request.id,
        decision,
        ...reviewDetails
      });
      if (!data?.request?.id) {
        throw new Error(data?.error || 'The registration review could not be saved.');
      }

      setRegistrationRequests((requests) => requests.map((item) => (
        item.id === request.id
          ? {
            ...item,
            status: data.request.status,
            employee_id: data.request.employee_id || null,
            full_name: data.request.full_name || null,
            phone_number: data.request.phone_number || null,
            department: data.request.department || null
          }
          : item
      )));
      setAccountSuccess(
        decision === 'approve'
          ? `PTV ID ${reviewDetails.employeeId} approved. Finish creating the ${data.request.requested_role} account.`
          : 'The ID photo registration request was rejected.'
      );
      if (decision === 'approve') {
        handleCreateAccountFromRegistration({
          ...request,
          ...data.request,
          id_image_url: request.id_image_url
        });
      }
      setRegistrationReviewRequest(null);
      setRegistrationReviewDraft({ ...emptyRegistrationReviewDraft });
      setRefreshKey((key) => key + 1);
    } catch (error) {
      if (decision === 'approve') setRegistrationReviewError(error.message);
      else setAccountListError(error.message);
    } finally {
      setAccountBusy(false);
    }
  };

  const handleApproveRegistrationRequest = (event) => {
    event.preventDefault();
    const role = registrationReviewDraft.role;
    const employeeId = registrationReviewDraft.employeeId.trim().toUpperCase();
    if (!/^[A-Z0-9][A-Z0-9._/-]{1,63}$/.test(employeeId)) {
      setRegistrationReviewError('Enter the PTV employee ID shown on the uploaded photo.');
      return;
    }
    const fullName = registrationReviewDraft.fullName.trim();
    if (!fullName || fullName.length > 150) {
      setRegistrationReviewError('Enter the full name shown on the PTV ID.');
      return;
    }
    if (!isValidPhoneNumber(registrationReviewDraft.phoneNumber)) {
      setRegistrationReviewError('Enter a valid contact phone number with 7 to 15 digits.');
      return;
    }
    if (role === 'user' && !isAllowedUserDepartment(registrationReviewDraft.department)) {
      setRegistrationReviewError('Choose a listed department or enter a valid custom department in uppercase.');
      return;
    }
    if (!['user', 'driver', 'guard'].includes(role)) {
      setRegistrationReviewError('Choose whether this approved ID will create a User, Driver, or Guard account.');
      return;
    }
    if (!registrationReviewRequest) return;
    handleReviewRegistrationRequest(registrationReviewRequest, 'approve', {
      role,
      employeeId,
      fullName,
      phoneNumber: registrationReviewDraft.phoneNumber.trim(),
      department: role === 'user' ? registrationReviewDraft.department.trim() : ''
    });
  };

  const handleCreateAccountFromRegistration = (request) => {
    const suggestedUsername = (request.full_name || 'ptv_user')
      .toLowerCase()
      .replace(/[^a-z0-9._-]+/g, '_')
      .replace(/^[._-]+|[._-]+$/g, '')
      .slice(0, 32);
    const username = suggestedUsername.length >= 3
      ? suggestedUsername
      : `ptv_${request.id.replace(/-/g, '').slice(0, 8).toLowerCase()}`;
    setAccountDraft({
      ...emptyAccountDraft,
      username,
      role: request.requested_role,
      phoneNumber: request.phone_number,
      department: request.department || '',
      registrationRequestId: request.id,
      registrationFullName: request.full_name,
      registrationEmployeeId: request.employee_id
    });
    setAccountError('');
    setAccountSuccess('');
    setIsAccountModalOpen(true);
  };

  const renderAuthView = () => (
    <LazyMotion features={domAnimation}>
      <main
        className={`auth-page${authRole === 'driver' ? ' auth-page--driver' : ''}${authRole === 'user' ? ' auth-page--user' : ''}`}
      >
      {authRole === 'user' && (
        <img className="auth-user-background" src={userLoginBackground} alt="" aria-hidden="true" />
      )}
      <AnimatePresence initial={false}>
        <m.div
          key={authRole === 'driver' ? 'driver-background' : 'standard-background'}
          className={`auth-portal-backdrop${authRole === 'driver' ? ' auth-driver-backdrop' : ' auth-standard-backdrop'}${authRole === 'user' ? ' auth-user-backdrop' : ''}`}
          aria-hidden="true"
          initial={{ clipPath: prefersReducedMotion ? 'inset(0)' : 'inset(0 100% 0 0)' }}
          animate={{ clipPath: 'inset(0)' }}
          exit={{ clipPath: prefersReducedMotion ? 'inset(0)' : 'inset(0 100% 0 0)' }}
          transition={{ duration: prefersReducedMotion ? 0 : 0.4, ease: 'easeInOut' }}
          style={{
            backgroundImage: authRole === 'user'
              ? 'none'
              : authRole === 'driver'
                ? `url(${driverBackdrop})`
                : `linear-gradient(90deg, rgba(255, 255, 255, 0.32) 0%, rgba(255, 255, 255, 0.22) 34%, rgba(255, 255, 255, 0.06) 62%, rgba(255, 255, 255, 0.04) 100%), linear-gradient(0deg, rgba(2, 28, 73, 0.1), transparent 26%), url(${backgroundPhoto})`
          }}
        />
      </AnimatePresence>
      <div className="auth-topline" aria-hidden="true">
        <span>TRACK · MANAGE · TRAVEL SMARTER</span>
        <i />
      </div>
      <m.div
        className="auth-layout"
        initial={prefersReducedMotion ? false : { opacity: 0, y: 14 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: prefersReducedMotion ? 0 : 0.45, ease: 'easeOut' }}
      >
        <div className="auth-driver-stage" aria-hidden="true">
          <m.img
            className="auth-driver-vehicle"
            src={driverVehicle}
            alt=""
            initial={false}
            animate={
              authRole === 'driver'
                ? { opacity: 1 }
                : { opacity: 0 }
            }
            transition={{
              duration: prefersReducedMotion ? 0 : 0.32,
              ease: 'easeOut'
            }}
          />
        </div>
        <section
          className="auth-intro"
          aria-label={authRole === 'driver' ? 'Driver portal' : 'PTV fleet management system'}
        >
          <div className="auth-branding">
            <div className="auth-logo-frame">
              <img src={ptvLogo} alt="PTV Para sa Bayan — People's Television" />
            </div>
            <div className="auth-brand-copy">
              <strong>PTV</strong>
              <span>PHILIPPINES TELEVISION</span>
            </div>
          </div>

          <AnimatePresence mode="wait" initial={false}>
            <m.div
              key={authRole}
              className={`auth-story${authRole === 'driver' ? ' auth-driver-story' : ''}`}
              initial={{
                opacity: 0,
                y: prefersReducedMotion ? 0 : 10,
                filter: prefersReducedMotion ? 'blur(0px)' : 'blur(8px)'
              }}
              animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
              exit={{
                opacity: 0,
                y: prefersReducedMotion ? 0 : -8,
                filter: prefersReducedMotion ? 'blur(0px)' : 'blur(8px)'
              }}
              transition={{ duration: prefersReducedMotion ? 0 : 0.28, ease: 'easeOut' }}
            >
              {authRole === 'driver' ? (
                <>
                  <h1>Driver Portal</h1>
                  <div className="auth-color-rule" aria-hidden="true">
                    <span />
                    <span />
                    <span />
                  </div>
                  <p className="auth-driver-description">
                    Log in to access your driving account and trip information.
                  </p>
                </>
              ) : (
                <>
                  <h1>Trip Ticket Management and GPS Vehicle Tracking System</h1>
                  <div className="auth-color-rule" aria-hidden="true">
                    <span />
                    <span />
                    <span />
                  </div>
                  <p className="auth-slogan"><strong>Travel Smart.</strong> <em>Be Informed.</em></p>
                  <m.div
                    className="auth-feature-list"
                    aria-label="Platform benefits"
                    initial={prefersReducedMotion ? false : 'hidden'}
                    animate="visible"
                    variants={authFeatureListVariants}
                  >
                    <m.div
                      className="auth-feature-card"
                      variants={authFeatureItemVariants}
                      whileHover={prefersReducedMotion ? undefined : { y: -3, scale: 1.02 }}
                    >
                      <MapPin aria-hidden="true" />
                      <span>Live Tracking</span>
                    </m.div>
                    <m.div
                      className="auth-feature-card"
                      variants={authFeatureItemVariants}
                      whileHover={prefersReducedMotion ? undefined : { y: -3, scale: 1.02 }}
                    >
                      <ShieldCheck aria-hidden="true" />
                      <span>Secure Access</span>
                    </m.div>
                    <m.div
                      className="auth-feature-card"
                      variants={authFeatureItemVariants}
                      whileHover={prefersReducedMotion ? undefined : { y: -3, scale: 1.02 }}
                    >
                      <ChartNoAxesColumnIncreasing aria-hidden="true" />
                      <span>Efficient Travel</span>
                    </m.div>
                  </m.div>
                </>
              )}
            </m.div>
          </AnimatePresence>
          <p className="auth-intro-foot">Public service in motion</p>
        </section>

        <section
          className="auth-login-side"
          aria-label={authMode === 'login' ? 'Sign in to portal' : 'Portal access'}
        >
          <m.div
            className="panel-block auth-panel"
            initial={prefersReducedMotion ? false : { opacity: 0, scale: 0.98 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: prefersReducedMotion ? 0 : 0.4, delay: prefersReducedMotion ? 0 : 0.12 }}
          >
            {authMode === 'login' && <div className="role-picker" role="group" aria-label="Choose your portal">
              {[
                {
                  id: 'user',
                  label: 'User',
                  icon: <UsersRound aria-hidden="true" />
                },
                {
                  id: 'driver',
                  label: 'Driver',
                  icon: <CarFront aria-hidden="true" />
                },
                {
                  id: 'admin',
                  label: 'Admin',
                  icon: <ShieldCheck aria-hidden="true" />
                },
                {
                  id: 'guard',
                  label: 'Guard',
                  icon: <Shield aria-hidden="true" />
                }
              ].map((role) => (
                <m.button
                  key={role.id}
                  type="button"
                  className={`role-option relative isolate focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 role-${role.id}${authRole === role.id ? ' is-selected' : ''}`}
                  aria-pressed={authRole === role.id}
                  onClick={() => setAuthRole(role.id)}
                  whileHover={prefersReducedMotion ? undefined : { y: -1 }}
                  whileTap={prefersReducedMotion ? undefined : { scale: 0.97 }}
                  transition={{ type: 'spring', stiffness: 420, damping: 26 }}
                >
                  <span className="role-icon">{role.icon}</span>
                  <span>{role.label}</span>
                </m.button>
              ))}
            </div>}

            <AnimatePresence mode="wait" initial={false}>
              {authMode === 'login' && <m.div
                key={authRole}
                className="auth-role-content"
                initial={{
                  opacity: 0,
                  x: prefersReducedMotion ? 0 : 8,
                  filter: prefersReducedMotion ? 'blur(0px)' : 'blur(8px)'
                }}
                animate={{ opacity: 1, x: 0, filter: 'blur(0px)' }}
                exit={{
                  opacity: 0,
                  x: prefersReducedMotion ? 0 : -8,
                  filter: prefersReducedMotion ? 'blur(0px)' : 'blur(8px)'
                }}
                transition={{ duration: prefersReducedMotion ? 0 : 0.28, ease: 'easeOut' }}
              >
                <div className="auth-login-heading">
                  <h2>Welcome to PTV!</h2>
                  <div className="auth-color-rule" aria-hidden="true">
                    <span />
                    <span />
                    <span />
                  </div>
                  <p className="auth-description">Sign in to continue to your account</p>
                </div>

                {userData.error && !userData.error.startsWith('Sign in with a Supabase account') && (
                  <p className="form-message error-message" role="alert">{userData.error}</p>
                )}
                {userData.error?.startsWith('No profile is linked') && (
                  <button type="button" className="text-button" onClick={handleSignOut}>Sign out of this account</button>
                )}

                <form className="app-form auth-form" onSubmit={handleAuthSubmit}>
                  <label className="auth-field">
                    <span>Username</span>
                    <span className="auth-input-wrap">
                      <UserRound aria-hidden="true" />
                      <input
                        type="text"
                        autoComplete="username"
                        placeholder="Username"
                        value={authEmail}
                        onChange={(event) => setAuthEmail(event.target.value)}
                        required
                      />
                    </span>
                  </label>
                  <label className="auth-field">
                    <span>Password</span>
                    <span className="auth-input-wrap auth-password-wrap">
                      <LockKeyhole aria-hidden="true" />
                      <input
                        type={authPasswordVisible ? 'text' : 'password'}
                        autoComplete="current-password"
                        placeholder="Password"
                        value={authPassword}
                        onChange={(event) => setAuthPassword(event.target.value)}
                        required
                      />
                      <button
                        type="button"
                        className="password-visibility"
                        aria-label={authPasswordVisible ? 'Hide password' : 'Show password'}
                        aria-pressed={authPasswordVisible}
                        onClick={() => setAuthPasswordVisible((visible) => !visible)}
                      >
                        {authPasswordVisible ? (
                          <EyeOff aria-hidden="true" />
                        ) : (
                          <Eye aria-hidden="true" />
                        )}
                      </button>
                    </span>
                  </label>

                  <label className="remember-me">
                    <input
                      type="checkbox"
                      checked={rememberMe}
                      onChange={(event) => setRememberMe(event.target.checked)}
                    />
                    <span>Remember Me</span>
                  </label>

                  <button type="submit" className="primary-btn auth-submit" disabled={authBusy}>
                    <span className="auth-submit-label">{authBusy ? 'Please wait…' : 'Sign In'}</span>
                    {!authBusy && <LogIn aria-hidden="true" />}
                  </button>
                </form>
                <button
                  type="button"
                  className="text-button"
                  onClick={() => setAuthMode('welcome')}
                >
                  Back to access options
                </button>
              </m.div>}
            </AnimatePresence>
            {authMode === 'welcome' && (
              <m.div
                className="auth-role-content"
                initial={{ opacity: 0, x: prefersReducedMotion ? 0 : 8 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: prefersReducedMotion ? 0 : -8 }}
              >
                <div className="auth-login-heading">
                  <h2>PTV Portal Access</h2>
                  <div className="auth-color-rule" aria-hidden="true"><span /><span /><span /></div>
                  <p className="auth-description">
                    New applicants must submit a photo of their PTV ID for Admin approval. You can sign in after Admin approves your ID and creates your account. Existing account holders can sign in now.
                  </p>
                </div>
                <div className="app-form auth-form">
                  <button
                    type="button"
                    className="primary-btn auth-submit"
                    onClick={() => {
                      setRegistrationError('');
                      setRegistrationSubmitted(false);
                      setAuthMode('register');
                    }}
                  >
                    Register with a photo of your PTV ID
                  </button>
                  <button
                    type="button"
                    className="secondary-btn auth-submit"
                    onClick={() => setAuthMode('login')}
                  >
                    Sign in to the portal
                  </button>
                </div>
              </m.div>
            )}
            {authMode === 'register' && (
              <m.div
                className="auth-role-content"
                initial={{ opacity: 0, x: prefersReducedMotion ? 0 : 8 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: prefersReducedMotion ? 0 : -8 }}
              >
                <div className="auth-login-heading">
                  <h2>Request portal access</h2>
                  <div className="auth-color-rule" aria-hidden="true"><span /><span /><span /></div>
                  <p className="auth-description">Choose your account type, then take a photo of your PTV ID or upload an image. An Admin will review it and add your account details if approved.</p>
                </div>
                <form className="app-form auth-form" onSubmit={handleRegistrationSubmit}>
                  <label className="auth-field">
                    <span>Account type requested</span>
                    <select
                      value={registrationDraft.role}
                      onChange={(event) => setRegistrationDraft((draft) => ({
                        ...draft,
                        role: event.target.value
                      }))}
                      disabled={registrationBusy}
                      required
                    >
                      <option value="user">User</option>
                      <option value="driver">Driver</option>
                      <option value="guard">Guard</option>
                    </select>
                  </label>
                  <div className="auth-field registration-photo-field">
                    <span>PTV ID photo</span>
                    <input
                      ref={registrationFileInputRef}
                      className="registration-file-input"
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      capture="environment"
                      aria-hidden="true"
                      tabIndex={-1}
                      onChange={(event) => {
                        setRegistrationDraft((draft) => ({
                          ...draft,
                          idPhoto: event.target.files?.[0] || null
                        }));
                        setRegistrationCameraError('');
                        event.target.value = '';
                      }}
                    />
                    <div className="registration-photo-controls">
                      <button
                        type="button"
                        className="secondary-btn"
                        onClick={handleOpenRegistrationCamera}
                        disabled={registrationBusy}
                      >
                        Open camera
                      </button>
                      <button
                        type="button"
                        className="text-button"
                        onClick={() => {
                          setRegistrationCameraError('');
                          registrationFileInputRef.current?.click();
                        }}
                        disabled={registrationBusy}
                      >
                        {registrationDraft.idPhoto ? 'Replace image' : 'Upload image'}
                      </button>
                    </div>
                    <small>Take a clear photo of the full ID or upload an image (JPEG, PNG, or WebP; up to 5 MB).</small>
                    {registrationDraft.idPhoto && registrationPhotoPreviewUrl && (
                      <div className="registration-photo-preview">
                        <img src={registrationPhotoPreviewUrl} alt="Preview of the selected PTV ID photo" />
                        <small>Selected: {registrationDraft.idPhoto.name}</small>
                        <div className="registration-photo-actions">
                          <button
                            type="button"
                            className="secondary-btn"
                            onClick={handleOpenRegistrationCamera}
                            disabled={registrationBusy}
                          >
                            Retake photo
                          </button>
                          <button
                            type="button"
                            className="text-button account-delete-button"
                            onClick={() => {
                              setRegistrationDraft((draft) => ({ ...draft, idPhoto: null }));
                              if (registrationFileInputRef.current) {
                                registrationFileInputRef.current.value = '';
                              }
                              setRegistrationError('');
                              setRegistrationCameraError('');
                            }}
                            disabled={registrationBusy}
                          >
                            Delete photo
                          </button>
                        </div>
                      </div>
                    )}
                    {registrationCameraError && (
                      <small className="form-message error-message" role="alert">{registrationCameraError}</small>
                    )}
                  </div>
                  {registrationError && <p className="form-message error-message" role="alert">{registrationError}</p>}
                  <button type="submit" className="primary-btn auth-submit" disabled={registrationBusy}>
                    <span className="auth-submit-label">{registrationBusy ? 'Submitting…' : 'Submit for ID approval'}</span>
                  </button>
                  <button
                    type="button"
                    className="text-button"
                    onClick={() => {
                      setRegistrationError('');
                      setAuthMode('welcome');
                    }}
                    disabled={registrationBusy}
                  >
                    Back to portal access
                  </button>
                </form>
              </m.div>
            )}
            {authMode === 'submitted' && (
              <m.div className="auth-role-content">
                <div className="auth-login-heading">
                  <h2>Registration submitted</h2>
                  <div className="auth-color-rule" aria-hidden="true"><span /><span /><span /></div>
                  <p className="auth-description">
                    {registrationSubmitted
                      ? 'Your PTV ID photo is awaiting Admin review. If approved, an Admin will create your portal login and share the sign-in details with you.'
                      : 'Your registration request could not be confirmed.'}
                  </p>
                </div>
                <button
                  type="button"
                  className="text-button"
                  onClick={() => {
                    setRegistrationSubmitted(false);
                    setAuthMode('welcome');
                  }}
                >
                  Back to portal access
                </button>
              </m.div>
            )}
          </m.div>
        </section>
      </m.div>

      {registrationCameraOpen && (
        <div
          className="modal-backdrop"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) closeRegistrationCamera();
          }}
        >
          <section
            className="booking-modal panel-block account-modal registration-camera-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="registration-camera-title"
          >
            <div className="panel-heading">
              <div>
                <span className="badge admin-badge">ID photo</span>
                <h2 id="registration-camera-title">Take a photo of your PTV ID</h2>
              </div>
              <button type="button" onClick={closeRegistrationCamera}>Close</button>
            </div>
            <video
              ref={registrationCameraVideoRef}
              className="registration-camera-preview"
              autoPlay
              muted
              playsInline
              onCanPlay={() => setRegistrationCameraReady(true)}
            />
            <p className="booking-intro">Keep the full ID inside the frame and make sure the text is clear.</p>
            {registrationCameraError && (
              <p className="form-message error-message" role="alert">{registrationCameraError}</p>
            )}
            <div className="account-actions registration-camera-actions">
              <button
                type="button"
                className="secondary-btn"
                onClick={closeRegistrationCamera}
              >
                Cancel
              </button>
              <button
                type="button"
                className="primary-btn admin-btn"
                onClick={handleCaptureRegistrationPhoto}
                disabled={!registrationCameraReady}
              >
                Take photo
              </button>
            </div>
          </section>
        </div>
      )}

      <footer className="auth-footer">
        <span>
          <Monitor aria-hidden="true" />
          Philippines Television <i aria-hidden="true">|</i> Fleet Management System
        </span>
        <strong>Serbisyong Bayan <span className="auth-footer-rule" aria-hidden="true" /></strong>
      </footer>
      </main>
    </LazyMotion>
  );

  const renderTicketRequestModal = () => {
    if (!isBookingOpen) return null;

    const isResubmittingRejectedTicket = String(editingTicket?.status || '').toLowerCase() === 'rejected';
    const now = new Date();
    const minimumTravelDate = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    const minimumTravelTime = bookingDraft.travelDate === minimumTravelDate
      ? `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`
      : undefined;

    return (
      <div
        className="modal-backdrop"
        onMouseDown={(event) => {
          if (event.target === event.currentTarget && !bookingBusy) handleCloseBooking();
        }}
      >
        <section className="booking-modal panel-block user-booking-modal" role="dialog" aria-modal="true" aria-labelledby="booking-title">
          <div className="panel-heading">
            <div>
              <span className="badge">
                {isResubmittingRejectedTicket ? 'Resubmit request' : editingTicket ? 'Edit request' : 'New request'}
              </span>
              <h2 id="booking-title">
                {isResubmittingRejectedTicket
                  ? 'Edit and resubmit trip request'
                  : editingTicket ? 'Edit trip ticket' : 'Request a trip ticket'}
              </h2>
            </div>
            <button
              type="button"
              aria-label={editingTicket ? 'Close ticket editor' : 'Close ticket request'}
              onClick={handleCloseBooking}
              disabled={bookingBusy}
            >
              Close
            </button>
          </div>
          <p className="booking-intro">
            {isResubmittingRejectedTicket
              ? 'Update the request details and send it back for Admin review.'
              : editingTicket
                ? 'You can edit this request while it is pending Admin review.'
              : 'User requests are reviewed by an Admin, who assigns a Driver and vehicle.'}
          </p>
          <form className="app-form" onSubmit={handleTicketRequest}>
            <div className="booking-pickup-field">
              <label htmlFor="booking-pickup">Pickup location</label>
              <div className="booking-location-input-row">
                <input
                  id="booking-pickup"
                  type="text"
                  autoComplete="street-address"
                  placeholder="Enter a place name or address"
                  value={bookingDraft.origin}
                  onChange={(event) => {
                    setBookingDraft((current) => ({ ...current, origin: event.target.value }));
                    setBookingLocationMessage('');
                    setBookingLocationError('');
                  }}
                  maxLength={160}
                  required
                />
                <button
                  type="button"
                  className="secondary-btn booking-location-button"
                  onClick={handleUseCurrentLocation}
                  disabled={bookingBusy || bookingLocationBusy}
                >
                  {bookingLocationBusy ? 'Locating…' : 'Use my current location'}
                </button>
              </div>
            </div>
            <label>
              Destination
              <input
                type="text"
                value={bookingDraft.destination}
                onChange={(event) => {
                  setBookingDraft((current) => ({ ...current, destination: event.target.value }));
                  setBookingLocationError('');
                }}
                maxLength={160}
                required
              />
            </label>
            <section className="booking-map-section" aria-label="Route map preview">
              <div className="booking-map-controls">
                <p className="booking-map-help">
                  Type place names or addresses for a live preview, or click the map to mark the destination.
                </p>
                <button
                  type="button"
                  className="secondary-btn"
                  onClick={() => (
                    bookingMapVisible
                      ? setBookingMapVisible(false)
                      : handlePreviewBookingMap()
                  )}
                  disabled={bookingBusy || bookingLocationBusy}
                  aria-expanded={bookingMapVisible}
                >
                  {bookingMapVisible ? 'Hide map' : 'Preview map'}
                </button>
              </div>
              {bookingLocationMessage && (
                <p className="form-message success-message" role="status">{bookingLocationMessage}</p>
              )}
              {bookingLocationError && (
                <p className="form-message error-message" role="alert">{bookingLocationError}</p>
              )}
              {bookingMapVisible
                ? (
                  <Suspense fallback={<p className="booking-map-placeholder">Loading map…</p>}>
                    <BookingMapPicker
                      pickupLocation={bookingDraft.origin}
                      destinationLocation={bookingDraft.destination}
                      onSelectDestination={({ latitude, longitude }) => {
                        setBookingDraft((current) => ({
                          ...current,
                          destination: `${latitude.toFixed(5)}, ${longitude.toFixed(5)}`
                        }));
                        setBookingLocationError('');
                        setBookingLocationMessage('Destination marked on the map.');
                      }}
                    />
                  </Suspense>
                )
                : (
                  <p className="booking-map-placeholder">
                    Enter a pickup location and destination, then preview the route here.
                  </p>
                )}
            </section>
            <label>
              Purpose
              <textarea
                value={bookingDraft.purpose}
                onChange={(event) => setBookingDraft({ ...bookingDraft, purpose: event.target.value })}
                maxLength={500}
                rows={3}
                required
              />
            </label>
            <div className="form-row">
              <label>
                Travel date
                <span className="user-date-time-control">
                  <input
                    type="date"
                    min={minimumTravelDate}
                    value={bookingDraft.travelDate}
                    onChange={(event) => setBookingDraft({ ...bookingDraft, travelDate: event.target.value })}
                    inputMode="none"
                    onKeyDown={(event) => {
                      if (
                        event.key.length === 1
                        && event.key !== ' '
                        && !event.ctrlKey
                        && !event.metaKey
                        && !event.altKey
                      ) event.preventDefault();
                    }}
                    onPaste={(event) => event.preventDefault()}
                    onCut={(event) => event.preventDefault()}
                    onDrop={(event) => event.preventDefault()}
                    required
                  />
                  <button type="button" onClick={handleOpenDateTimePicker} aria-label="Open travel date calendar">
                    <CalendarDays size={16} aria-hidden="true" />
                  </button>
                </span>
              </label>
              <label>
                Requested departure time
                <span className="user-date-time-control">
                  <input
                    type="time"
                    min={minimumTravelTime}
                    value={bookingDraft.departureTime}
                    onChange={(event) => setBookingDraft({
                      ...bookingDraft,
                      departureTime: event.target.value
                    })}
                    inputMode="none"
                    onKeyDown={(event) => {
                      if (
                        event.key.length === 1
                        && event.key !== ' '
                        && !event.ctrlKey
                        && !event.metaKey
                        && !event.altKey
                      ) event.preventDefault();
                    }}
                    onPaste={(event) => event.preventDefault()}
                    onCut={(event) => event.preventDefault()}
                    onDrop={(event) => event.preventDefault()}
                    required
                  />
                  <button type="button" onClick={handleOpenDateTimePicker} aria-label="Open departure time picker">
                    <Clock3 size={16} aria-hidden="true" />
                  </button>
                </span>
              </label>
            </div>
            <label>
              Passengers
              <select
                value={bookingDraft.passengerCount}
                onChange={(event) => {
                  const passengerCount = Number(event.target.value);
                  setBookingDraft((currentDraft) => ({
                    ...currentDraft,
                    passengerCount: event.target.value,
                    passengerNames: Array.from({ length: passengerCount }, (_, index) => (
                      currentDraft.passengerNames[index] || ''
                    ))
                  }));
                }}
              >
                {Array.from({ length: 8 }, (_, index) => index + 1).map((count) => (
                  <option key={count} value={count}>{count}</option>
                ))}
              </select>
            </label>
            <div className="passenger-name-fields">
              <p>Enter the name of each passenger.</p>
              {Array.from({ length: Number(bookingDraft.passengerCount) }, (_, index) => (
                <label key={index}>
                  Passenger {index + 1} name
                  <input
                    type="text"
                    value={bookingDraft.passengerNames[index] || ''}
                    onChange={(event) => {
                      setBookingDraft((currentDraft) => {
                        const passengerNames = [...currentDraft.passengerNames];
                        passengerNames[index] = event.target.value;
                        return { ...currentDraft, passengerNames };
                      });
                    }}
                    maxLength={100}
                    autoComplete="off"
                    required
                  />
                </label>
              ))}
            </div>
            {bookingError && <p className="form-message error-message" role="alert">{bookingError}</p>}
            <div className="modal-actions">
              <button
                type="button"
                className="secondary-btn"
                onClick={handleCloseBooking}
                disabled={bookingBusy}
              >
                Cancel
              </button>
              <button type="submit" className="primary-btn" disabled={bookingBusy}>
                {bookingBusy
                ? (isResubmittingRejectedTicket ? 'Resubmitting…' : editingTicket ? 'Saving…' : 'Submitting…')
                : (isResubmittingRejectedTicket ? 'Resubmit request' : editingTicket ? 'Save changes' : 'Submit request')}
              </button>
            </div>
          </form>
        </section>
      </div>
    );
  };

  const renderUserView = () => {
    const userName = userData.profile?.full_name || 'Passenger';
    const avatarUrl = userData.profile?.avatar_url;
    const emergencyContactNumber = userData.adminEmergencyContactNumber
      ? String(userData.adminEmergencyContactNumber).replace(/[^\d+]/g, '')
      : '';
    const emergencyContacts = [
      ...(Array.isArray(userData.adminEmergencyNamedContacts)
        ? userData.adminEmergencyNamedContacts
        : []),
      ...(emergencyContactNumber
        ? [{
          id: 'primary',
          name: 'Admin',
          phoneNumber: userData.adminEmergencyContactNumber
        }]
        : [])
    ].filter((contact, index, contacts) => (
      contact?.phoneNumber
      && contacts.findIndex((item) => item?.phoneNumber === contact.phoneNumber) === index
    ));
    const activeTrip = userData.schedules.find(
      (trip) => !['completed', 'cancelled'].includes(trip.status)
    )
      || userData.schedules[0]
      || null;
    const trackingTrip = activeTrackingSchedules[0] || activeTrip;
    const activeTripTicket = userData.tickets.find((ticket) => ticket.id === activeTrip?.ticket_id);
    const tripStatus = getField(activeTrip, ['status']);
    const driverName = getField(activeTrip, ['driver_name']) || '—';
    const vehicle = activeTrip
      ? [activeTrip.vehicle_plate_number, activeTrip.vehicle_model].filter(Boolean).join(' · ')
      : null;
    const tripRoute = getRoute(activeTrip);
    const routeLabel = tripRoute !== 'Route not set' ? tripRoute : getRoute(activeTripTicket);
    const departureTime = getField(activeTrip, ['departure_at']);
    const departureDate = departureTime || getField(activeTripTicket, ['travel_date']);
    const passengerCount = getField(activeTrip, ['passenger_count'])
      || getField(activeTripTicket, ['passenger_count']);
    const latestLocation = trackingTrip
      ? userData.locations.find((location) => location.trip_schedule_id === trackingTrip.id)
      : null;
    const getNotificationReadState = (item) => {
      const read = getField(item, ['is_read', 'read']);
      return read === true || read === 'true';
    };
    const unreadReminderCount = userData.notifications.filter((item) => {
      const read = getField(item, ['is_read', 'read']);
      return read === false || read === 'false';
    }).length;
    const normalizedSearch = userDashboardSearch.trim().toLowerCase();
    const matchesSearch = (...values) => (
      !normalizedSearch
      || values.some((value) => String(value || '').toLowerCase().includes(normalizedSearch))
    );
    const filteredTickets = userData.tickets.filter((ticket) => {
      const ticketSchedule = userData.schedules.find((item) => item.ticket_id === ticket.id);
      return matchesSearch(
        ticket.purpose,
        ticket.status,
        getRoute(ticketSchedule || ticket)
      ) || matchesTicketReferenceSearch(normalizedSearch, ticket);
    });
    const approvedRequestCount = userData.tickets.filter(
      (ticket) => ['approved', 'confirmed', 'assigned'].includes(
        String(ticket.status || '').toLowerCase()
      )
    ).length;
    const pendingRequestCount = userData.tickets.filter(
      (ticket) => String(ticket.status || '').toLowerCase() === 'pending'
    ).length;
    const completedTripCount = userData.schedules.filter(
      (trip) => trip.status === 'completed'
    ).length;
    const now = new Date();
    const toDateKey = (date) => (
      `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
    );
    const chartDates = Array.from({ length: 7 }, (_, index) => (
      new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6 + index)
    ));
    const chartBuckets = new Map(chartDates.map((date) => [
      toDateKey(date),
      { requests: 0, approved: 0, pending: 0, completed: 0 }
    ]));
    userData.tickets.forEach((ticket) => {
      const requestDate = new Date(ticket.created_at || ticket.travel_date || ticket.booking_date || '');
      if (Number.isNaN(requestDate.getTime())) return;
      const bucket = chartBuckets.get(toDateKey(requestDate));
      if (!bucket) return;
      bucket.requests += 1;
      const status = String(ticket.status || '').toLowerCase();
      if (['approved', 'confirmed', 'assigned'].includes(status)) bucket.approved += 1;
      if (status === 'pending') bucket.pending += 1;
      if (status === 'completed') bucket.completed += 1;
    });
    const chartSeries = [
      { label: 'My Requests', key: 'requests', color: '#1674ed' },
      { label: 'Approved', key: 'approved', color: '#0db27a' },
      { label: 'Pending', key: 'pending', color: '#f3b400' },
      { label: 'Completed', key: 'completed', color: '#ed3440' }
    ].map((series) => ({
      ...series,
      values: chartDates.map((date) => chartBuckets.get(toDateKey(date))[series.key])
    }));
    const chartMaxValue = Math.max(2, ...chartSeries.flatMap((series) => series.values));
    const chartPlot = { left: 34, top: 12, width: 520, height: 126 };
    const chartX = (index) => chartPlot.left + (chartPlot.width * index) / (chartDates.length - 1);
    const chartY = (value) => (
      chartPlot.top + chartPlot.height - (value / chartMaxValue) * chartPlot.height
    );
    const ticketStatusLabel = (ticket) => String(getField(ticket, ['status']) || 'Pending');
    const getTicketReference = (ticket) => (
      String(getField(ticket, ['ticket_number', 'ticket_code', 'id']) || '—').slice(0, 12)
    );
    const userInitials = userName
      .split(/\s+/)
      .map((part) => part[0])
      .join('')
      .slice(0, 2)
      .toUpperCase();
    const userPageHeading = {
      tickets: ['Trip Requests', 'Review the status and details of your submitted requests.'],
      monitoring: ['Trip Monitoring', 'See the status and details of your current trips.'],
      'request-overview': ['Reports', 'Review your trip request activity over the last seven days.'],
      'tracking-map': ['Maps & Tracking', 'View live locations for trips currently in progress.'],
      notifications: ['Notifications', 'Review updates and reminders for your account.']
    }[activeUserNav];
    return (
      <>
        <div className={`user-portal-layout${isMobileNavigationOpen ? ' is-mobile-nav-open' : ''}`}>
          <aside className="user-portal-sidebar">
            <button
              type="button"
              className="mobile-nav-close"
              aria-label="Close navigation menu"
              onClick={() => setIsMobileNavigationOpen(false)}
            >
              <X size={20} aria-hidden="true" />
            </button>
            <a
              className="user-portal-brand"
              href="#overview"
              aria-label="PTV User Dashboard"
              onClick={(event) => {
                event.preventDefault();
                navigateUserPage('overview');
              }}
            >
              <img src={ptvLogo} alt="PTV Philippines Television" />
            </a>
            <nav className="user-portal-nav" id="user-portal-navigation" aria-label="User navigation">
              {[
                { id: 'overview', label: 'Dashboard', icon: Monitor },
                { id: 'tickets', label: 'Trip Requests', icon: ClipboardList },
                { id: 'monitoring', label: 'Trip Monitoring', icon: MapPinned },
                { id: 'request-overview', label: 'Reports', icon: ChartNoAxesColumnIncreasing },
                { id: 'tracking-map', label: 'Maps & Tracking', icon: MapPin }
              ].map(({ id, label, icon: Icon }) => {
                const className = activeUserNav === id ? 'active' : '';
                const contents = (
                  <>
                    <Icon size={16} aria-hidden="true" />
                    <span>{label}</span>
                    {unreadReminderCount > 0 && (
                      <span className="user-nav-count" aria-label={`${unreadReminderCount} unread updates`}>
                        {unreadReminderCount > 9 ? '9+' : unreadReminderCount}
                      </span>
                    )}
                  </>
                );

                return (
                  <a
                    key={id}
                    className={className}
                    href={`#${id}`}
                    onClick={(event) => {
                      event.preventDefault();
                      navigateUserPage(id, unreadReminderCount > 0);
                    }}
                    title={label}
                  >
                    {contents}
                  </a>
                );
              })}
            </nav>
            <div className="user-sidebar-promo">
              <span className="ptv-color-stripe" aria-hidden="true"><i /><i /><i /></span>
              <strong>Travel Smart.</strong>
              <em>Be Informed.</em>
              <small>Philippines Television</small>
            </div>
            <div className="user-sidebar-footer">PTV Vehicle Monitoring System</div>
          </aside>
          {isMobileNavigationOpen && (
            <button
              type="button"
              className="mobile-nav-backdrop"
              aria-label="Close navigation menu"
              onClick={() => setIsMobileNavigationOpen(false)}
            />
          )}

          <div className="user-portal-main">
            <header className="user-portal-topbar">
              <MobileNavToggle
                isOpen={isMobileNavigationOpen}
                onClick={() => setIsMobileNavigationOpen((open) => !open)}
                controls="user-portal-navigation"
                className="user-mobile-nav-toggle"
              />
              <label className="user-dashboard-search">
                <Search size={16} aria-hidden="true" />
                <input
                  type="search"
                  value={userDashboardSearch}
                  onChange={(event) => setUserDashboardSearch(event.target.value)}
                  placeholder="Search requests, locations, or full TKT / last 4..."
                  aria-label="Search trip requests"
                />
              </label>
              <div className="user-topbar-actions">
                <span className="user-access-badge">
                  <ShieldCheck size={17} aria-hidden="true" />
                  <span><strong>PTV User</strong><small>Vehicle Monitoring System</small></span>
                </span>
                <div className="user-notification-menu" ref={userNotificationPopoverRef}>
                  <button
                    type="button"
                    className="user-notification-button"
                    aria-label={`View notifications; ${unreadReminderCount} unread`}
                    aria-expanded={isUserNotificationsOpen}
                    aria-controls="user-notification-popover"
                    onClick={(event) => {
                      if (!isUserNotificationsOpen) {
                        userNotificationsTriggerRef.current = event.currentTarget;
                      }
                      setIsUserNotificationsOpen((open) => !open);
                    }}
                  >
                    <Bell size={18} aria-hidden="true" />
                    {unreadReminderCount > 0 && <span>{unreadReminderCount > 9 ? '9+' : unreadReminderCount}</span>}
                  </button>
                  {isUserNotificationsOpen && (
                    <section
                      className="user-notification-popover"
                      id="user-notification-popover"
                      role="region"
                      aria-label="Notifications"
                    >
                      <header className="user-notification-popover-heading">
                        <div>
                          <h2>Notifications</h2>
                          <span>{unreadReminderCount ? `${unreadReminderCount} unread` : 'You’re all caught up'}</span>
                        </div>
                        <div>
                          <button
                            type="button"
                            className="user-card-action"
                            onClick={handleMarkRemindersRead}
                            disabled={!unreadReminderCount || userData.loading}
                          >
                            Mark read
                          </button>
                          <button
                            type="button"
                            className="user-notification-close"
                            onClick={() => {
                              setIsUserNotificationsOpen(false);
                              userNotificationsTriggerRef.current?.focus();
                            }}
                            aria-label="Close notifications"
                          >
                            Close
                          </button>
                        </div>
                      </header>
                      {notificationError && <p className="user-dashboard-message is-error" role="alert">{notificationError}</p>}
                      {userData.loading ? (
                        <p className="user-panel-empty">Loading notifications…</p>
                      ) : userData.notifications.length ? (
                        <ul className="user-notification-list">
                          {userData.notifications.slice(0, 5).map((item) => (
                            <li key={item.id} className={getNotificationReadState(item) ? 'is-read' : ''}>
                              <i aria-hidden="true" />
                              <span>
                                <strong>{getField(item, ['title', 'subject']) || 'Notification'}</strong>
                                <small>{getField(item, ['message', 'body', 'description']) || 'No message provided.'}</small>
                              </span>
                              <time>{formatTime(item.created_at)}</time>
                            </li>
                          ))}
                        </ul>
                      ) : <p className="user-panel-empty">No notifications are visible to this account.</p>}
                    </section>
                  )}
                </div>
                <div className="user-header-profile">
                  <span className="user-header-avatar">
                    {avatarUrl ? <img src={avatarUrl} alt="" /> : userInitials}
                  </span>
                  <span><strong>{userName}</strong><small>User account</small></span>
                </div>
                <button type="button" className="user-signout-button" onClick={handleSignOut}>Sign out</button>
              </div>
            </header>

            <main className="user-portal-dashboard" id="overview" data-active-page={activeUserNav}>
              {userPageHeading && (
                <header className="user-page-heading">
                  <span>PTV USER PORTAL</span>
                  <h1>{userPageHeading[0]}</h1>
                  <p>{userPageHeading[1]}</p>
                </header>
              )}
              <section
                className="user-portal-hero"
                style={{ backgroundImage: `linear-gradient(90deg, rgba(242, 247, 255, .97) 0%, rgba(242, 247, 255, .86) 42%, rgba(242, 247, 255, .1) 100%), url("${backgroundPhoto}")` }}
              >
                <div className="user-hero-copy">
                  <span className="user-hero-eyebrow">PTV VEHICLE MONITORING SYSTEM</span>
                  <h1>Welcome, {userName}!</h1>
                  <p>Real-time monitoring. Smarter coordination. A more connected Philippines.</p>
                  <div className="user-hero-actions">
                    <button
                      type="button"
                      className="user-primary-action"
                      disabled={!userData.profile || userData.loading}
                      onClick={handleOpenBooking}
                    >
                      <FileText size={16} aria-hidden="true" /> Request a Trip
                    </button>
                    <a
                      href="#monitoring"
                      className="user-secondary-action"
                      onClick={(event) => {
                        event.preventDefault();
                        navigateUserPage('monitoring');
                      }}
                    >
                      <MapPinned size={16} aria-hidden="true" /> Monitor Trips
                    </a>
                  </div>
                  <div className="user-hero-highlights">
                    <span><ClipboardList size={16} aria-hidden="true" /><strong>Track Requests</strong><small>from anywhere</small></span>
                    <span><MapPin size={16} aria-hidden="true" /><strong>Monitor Trips</strong><small>in real time</small></span>
                    <span><Bell size={16} aria-hidden="true" /><strong>Stay Informed</strong><small>with trip updates</small></span>
                  </div>
                </div>
                <div className="user-hero-trip">
                  <span>{activeTrip ? 'YOUR TRIP OVERVIEW' : 'YOUR TRIP STATUS'}</span>
                  <strong>
                    {activeTrip
                      ? routeLabel
                      : userData.loading
                        ? 'Loading trip data…'
                        : userData.error
                          ? 'Trip data unavailable'
                          : 'No upcoming trip'}
                  </strong>
                  <small>{tripStatus ? getTripStatusLabel(tripStatus) : 'Request a trip to get started'}</small>
                  <div><Clock3 size={15} aria-hidden="true" /> {formatTime(departureTime)} · {formatDate(departureDate)}</div>
                </div>
              </section>

              {bookingMessage && <p className="user-dashboard-message is-success" role="status">{bookingMessage}</p>}
              {userData.error && <p className="user-dashboard-message is-error" role="alert">{userData.error}</p>}

              <section className="user-portal-kpis" aria-label="Trip request summary">
                {[
                  { label: 'My Requests', value: userData.loading ? '—' : userData.tickets.length, detail: 'Total requests submitted', icon: FileText, tone: 'blue', target: '#tickets' },
                  { label: 'Approved Requests', value: userData.loading ? '—' : approvedRequestCount, detail: 'Requests approved', icon: Check, tone: 'green', target: '#tickets' },
                  { label: 'Pending Requests', value: userData.loading ? '—' : pendingRequestCount, detail: 'For review and approval', icon: Clock3, tone: 'yellow', target: '#tickets' },
                  { label: 'Completed Trips', value: userData.loading ? '—' : completedTripCount, detail: 'Trips successfully completed', icon: Check, tone: 'red', target: '#request-overview' }
                ].map(({ label, value, detail, icon: Icon, tone, target }) => (
                  <a
                    className="user-portal-kpi"
                    href={target}
                    key={label}
                    onClick={(event) => {
                      event.preventDefault();
                      navigateUserPage(target.slice(1));
                    }}
                  >
                    <span className={`user-kpi-icon tone-${tone}`}><Icon size={19} aria-hidden="true" /></span>
                    <span className="user-kpi-copy"><strong>{label}</strong><b>{value}</b><small>{detail}</small></span>
                    <span className="user-kpi-chevron" aria-hidden="true">›</span>
                  </a>
                ))}
              </section>

              <section className="user-dashboard-main-grid">
                <section className="user-portal-card user-request-chart-card" id="request-overview">
                  <header className="user-card-heading">
                    <div><ChartNoAxesColumnIncreasing size={17} aria-hidden="true" /><h2>Trip Request Overview</h2></div>
                    <span>Last 7 days</span>
                  </header>
                  <div className="user-chart-legend">
                    {chartSeries.map((series) => (
                      <span key={series.key}><i style={{ backgroundColor: series.color }} />{series.label}</span>
                    ))}
                  </div>
                  <svg
                    className="user-request-chart"
                    viewBox="0 0 580 180"
                    role="img"
                    aria-label="Trip requests by status over the last seven days"
                  >
                    {[0, 1, 2, 3].map((step) => {
                      const y = chartPlot.top + (chartPlot.height * step) / 3;
                      const value = Math.round(chartMaxValue * (1 - step / 3));
                      return (
                        <g key={step}>
                          <line x1={chartPlot.left} y1={y} x2={chartPlot.left + chartPlot.width} y2={y} />
                          <text x="24" y={y + 3} textAnchor="end">{value}</text>
                        </g>
                      );
                    })}
                    {chartDates.map((date, index) => (
                      <text key={toDateKey(date)} x={chartX(index)} y="166" textAnchor="middle">
                        {new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric' }).format(date)}
                      </text>
                    ))}
                    {chartSeries.map((series) => {
                      const points = series.values
                        .map((value, index) => `${chartX(index)},${chartY(value)}`)
                        .join(' ');
                      return (
                        <g key={series.key}>
                          <polyline points={points} stroke={series.color} />
                          {series.values.map((value, index) => (
                            <circle
                              key={`${series.key}-${index}`}
                              cx={chartX(index)}
                              cy={chartY(value)}
                              r="2.5"
                              fill={series.color}
                            />
                          ))}
                        </g>
                      );
                    })}
                  </svg>
                  {!userData.loading && !userData.tickets.length && (
                    <p className="user-chart-empty">Request activity will appear here after you submit a trip request.</p>
                  )}
                </section>

                <section className="user-portal-card user-live-map-card" id="monitoring">
                  <header className="user-card-heading">
                    <div><MapPinned size={17} aria-hidden="true" /><h2>Live Tracking Network</h2></div>
                    <span className={`user-online-status${userData.error ? ' is-error' : ''}`}><i />{userData.error ? 'Connection issue' : 'System online'}</span>
                  </header>
                  <div className="user-live-map" id="tracking-map">
                    {userData.loading ? (
                      <div className="user-map-empty">Loading live trips…</div>
                    ) : (
                      <Suspense fallback={<div className="user-map-empty">Loading live map…</div>}>
                        <LiveTripsMap
                          key={`user-live-map-${liveMaintenanceUpdateKey}`}
                          schedules={activeTrackingSchedules}
                          locations={userData.locations}
                          profiles={userData.profiles}
                          vehicles={userData.vehicles}
                          showMapWhenEmpty
                        />
                      </Suspense>
                    )}
                  </div>
                  {trackingTrip && (
                    <p className="user-location-caption">
                      {getTripStatusLabel(trackingTrip.status)}
                      {latestLocation
                        ? ` · Updated ${formatDate(latestLocation.recorded_at)} at ${formatTime(latestLocation.recorded_at)}`
                        : ' · Waiting for the Driver’s first location update'}
                      {latestLocation && (
                        <>
                          {' · '}
                          <a
                            href={`https://www.google.com/maps?q=${encodeURIComponent(latestLocation.latitude)},${encodeURIComponent(latestLocation.longitude)}`}
                            target="_blank"
                            rel="noreferrer"
                          >
                            Open Google Maps
                          </a>
                        </>
                      )}
                    </p>
                  )}
                </section>

                <aside className="user-dashboard-right-column">
                  <section className="user-portal-card user-date-card" aria-label="Current date and time">
                    <LiveClock />
                    <span className="user-date-icon"><Clock3 size={22} aria-hidden="true" /></span>
                  </section>
                  <section className="user-portal-card user-trip-summary-card" id="profile-summary">
                    <header className="user-card-heading">
                      <div><UserRound size={17} aria-hidden="true" /><h2>Trip Overview</h2></div>
                    </header>
                    <div className="user-trip-summary-route">
                      <small>Current route</small>
                      <strong>{routeLabel}</strong>
                      <span className={`user-request-status ${getStatusClass(tripStatus)}`}>
                        {tripStatus ? getTripStatusLabel(tripStatus) : 'No active trip'}
                      </span>
                    </div>
                    <dl className="user-trip-summary-details">
                      <div><dt>Driver</dt><dd>{driverName}</dd></div>
                      <div><dt>Vehicle</dt><dd>{vehicle || '—'}</dd></div>
                      <div><dt>Departure</dt><dd>{formatTime(departureTime)} · {formatDate(departureDate)}</dd></div>
                      <div><dt>Passengers</dt><dd>{passengerCount ?? '—'}</dd></div>
                    </dl>
                  </section>
                  <section className="user-portal-card driver-emergency-card">
                    <header className="user-card-heading">
                      <div><Bell size={17} aria-hidden="true" /><h2>Emergency Contacts</h2></div>
                    </header>
                    {userData.adminEmergencyContactError ? (
                      <p role="alert">{userData.adminEmergencyContactError}</p>
                    ) : emergencyContacts.length ? (
                      <div className="named-emergency-list">
                        {emergencyContacts.map((contact) => {
                          const phoneNumber = String(contact.phoneNumber || '').replace(/[^\d+]/g, '');
                          const contactName = String(contact.name || 'Admin');
                          return (
                            <div className="driver-emergency-contact" key={contact.id || `${contactName}-${phoneNumber}`}>
                              <span>
                                {contactName}:{' '}
                                <a href={`tel:${phoneNumber}`}>{contact.phoneNumber}</a>
                              </span>
                              <a
                                className="driver-emergency-call"
                                href={`tel:${phoneNumber}`}
                                aria-label={`Call ${contactName} at ${contact.phoneNumber}`}
                              >
                                Call
                              </a>
                            </div>
                          );
                        })}
                        <small>Contact the Admin or a named emergency number for assistance.</small>
                      </div>
                    ) : (
                      <>
                        <p>No Admin emergency contact has been saved yet.</p>
                        <small>Contact the Admin for assistance.</small>
                      </>
                    )}
                  </section>
                </aside>
              </section>

              <section className="user-dashboard-lower-grid">
                <section className="user-portal-card user-request-table-card" id="tickets">
                  <header className="user-card-heading">
                    <div><ClipboardList size={17} aria-hidden="true" /><h2>Recent Trip Requests</h2></div>
                    <div className="user-table-actions">
                      <button type="button" className="user-card-action" onClick={() => setRefreshKey((key) => key + 1)}>
                        Refresh
                      </button>
                      <button
                        type="button"
                        className="user-card-action is-primary"
                        disabled={!userData.profile || userData.loading}
                        onClick={handleOpenBooking}
                      >
                        New Request
                      </button>
                    </div>
                  </header>
                  <div className="user-request-table-scroll">
                    <table className="user-request-table">
                      <thead>
                        <tr><th>Reference No.</th><th>Purpose</th><th>Destination</th><th>Date Requested</th><th>Status</th><th>Actions</th></tr>
                      </thead>
                      <tbody>
                        {userData.loading ? (
                          <tr><td colSpan="6">Loading your trip requests…</td></tr>
                        ) : userData.error ? (
                          <tr><td colSpan="6">{userData.error}</td></tr>
                        ) : filteredTickets.length ? (
                          filteredTickets.map((ticket) => {
                            const status = ticketStatusLabel(ticket);
                            const requestedAt = getField(ticket, ['created_at']);
                            const requestedDate = requestedAt
                              || getField(ticket, ['travel_date', 'booking_date']);
                            const linkedTrip = userData.schedules.find((item) => item.ticket_id === ticket.id);
                            const destination = getField(ticket, ['destination', 'to', 'dropoff_location', 'end_location'])
                              || (linkedTrip ? getRoute(linkedTrip) : getRoute(ticket));
                            return (
                              <tr key={ticket.id}>
                                <td>{getTicketReference(ticket)}</td>
                                <td>{ticket.purpose || '—'}</td>
                                <td>{destination}</td>
                                <td>
                                  {formatDate(requestedDate)}
                                  {requestedAt && <small className="user-requested-time">{formatTime(requestedAt)}</small>}
                                </td>
                                <td><span className={`user-request-status ${getStatusClass(status)}`}>{status}</span></td>
                                <td>
                                  <button type="button" className="user-table-link" onClick={() => handleViewTicket(ticket)}>
                                    View
                                  </button>
                                  {['pending', 'rejected'].includes(status.toLowerCase()) && (
                                    <button
                                      type="button"
                                      className="user-table-link"
                                      onClick={() => handleOpenTicketEdit(ticket)}
                                      disabled={userData.loading}
                                    >
                                      {status.toLowerCase() === 'rejected' ? 'Edit & resubmit' : 'Edit'}
                                    </button>
                                  )}
                                </td>
                              </tr>
                            );
                          })
                        ) : (
                          <tr>
                            <td colSpan="6">
                              {normalizedSearch
                                ? 'No trip requests match your search.'
                                : 'No trip requests are visible to this account.'}
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </section>

              </section>

              {activeUserNav === 'notifications' && (
                <section
                  id="notifications"
                  className="user-portal-card user-notifications-page"
                  aria-labelledby="user-notifications-title"
                >
                  <header className="user-card-heading">
                    <div>
                      <Bell size={17} aria-hidden="true" />
                      <h2 id="user-notifications-title">All notifications</h2>
                    </div>
                    <button
                      type="button"
                      className="user-card-action"
                      onClick={handleMarkRemindersRead}
                      disabled={!unreadReminderCount || userData.loading}
                    >
                      Mark all read
                    </button>
                  </header>
                  {notificationError && (
                    <p className="user-dashboard-message is-error" role="alert">{notificationError}</p>
                  )}
                  {userData.loading ? (
                    <p className="user-panel-empty">Loading notifications…</p>
                  ) : userData.notifications.length ? (
                    <ul className="user-notification-list">
                      {userData.notifications.map((item) => (
                        <li key={item.id} className={getNotificationReadState(item) ? 'is-read' : ''}>
                          <i aria-hidden="true" />
                          <span>
                            <strong>{getField(item, ['title', 'subject']) || 'Notification'}</strong>
                            <small>{getField(item, ['message', 'body', 'description']) || 'No message provided.'}</small>
                          </span>
                          <time>{formatTime(item.created_at)}</time>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="user-panel-empty">No notifications are visible to this account.</p>
                  )}
                </section>
              )}

              <footer className="user-portal-footer">
                <span>© {now.getFullYear()} People’s Television Network, Inc.</span>
                <span>PTV Vehicle Monitoring System</span>
                <span>Help &amp; Support</span>
              </footer>
            </main>
          </div>
        </div>
        {renderTicketDetailsModal(viewingTicket)}
        {renderTicketRequestModal()}
      </>
    );
  };

  const renderScheduleEditModal = () => (
    <div
      className="modal-backdrop"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) handleCloseScheduleEdit();
      }}
    >
      <section
        className="booking-modal panel-block schedule-edit-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="schedule-edit-title"
      >
        <div className="panel-heading">
          <div>
            <span className="badge admin-badge">Scheduled trip</span>
            <h2 id="schedule-edit-title">Change assigned Driver</h2>
          </div>
          <button type="button" onClick={handleCloseScheduleEdit} disabled={scheduleEditBusy}>
            Close
          </button>
        </div>
        <p className="booking-intro">
          Choose a different Driver. The route, date, time, passenger count, purpose, and vehicle will stay the same.
        </p>
        <form className="app-form" onSubmit={handleReassignScheduledDriver}>
          <label htmlFor="schedule-driver">
            Assigned Driver
            <select
              id="schedule-driver"
              value={scheduleEditDraft.driverId}
              onChange={(event) => setScheduleEditDraft({ driverId: event.target.value })}
              required
            >
              <option value="">Select a Driver</option>
              {getAvailableDriversForDate(
                userData.drivers,
                userData.schedules,
                editingSchedule.scheduled_date,
                editingSchedule.id,
                userData.leaveRequests
              ).map((driver) => (
                <option key={driver.id} value={driver.id}>
                  {driver.full_name || 'Driver'}
                </option>
              ))}
            </select>
          </label>
          {scheduleEditError && (
            <p className="form-message error-message" role="alert">{scheduleEditError}</p>
          )}
          <div className="modal-actions">
            <button
              type="button"
              className="secondary-btn"
              onClick={handleCloseScheduleEdit}
              disabled={scheduleEditBusy}
            >
              Cancel
            </button>
            <button
              type="submit"
              className="primary-btn"
              disabled={scheduleEditBusy || userData.drivers.length === 0}
            >
              {scheduleEditBusy ? 'Saving…' : 'Save Driver'}
            </button>
          </div>
        </form>
      </section>
    </div>
  );

  const renderTicketDetailsModal = (ticketRecord, title = 'Trip details') => {
    if (!ticketRecord) return null;

    const ticket = userData.schedules.find((trip) => trip.id === ticketRecord.id)
      || userData.tickets.find((record) => record.id === ticketRecord.id)
      || ticketRecord;
    if (editingSchedule?.id === ticket.id) return renderScheduleEditModal();

    const passengerNamesTicketId = ticket.ticket_id || ticket.id;
    const passengerCount = Number(ticket.passenger_count) || 0;
    const linkedSchedule = userData.schedules.find((trip) => trip.ticket_id === ticket.id);
    const associatedSchedule = ticket.ticket_id ? ticket : linkedSchedule;
    const ticketTravelDate = associatedSchedule?.scheduled_date
      || ticket.travel_date
      || (ticket.departure_at ? localDateToDateKey(new Date(ticket.departure_at)) : '');
    const canAdminEditScheduledDetails = (
      userData.profile?.role === 'admin'
      && associatedSchedule?.status === 'scheduled'
    );
    const isEditingTicketDetails = (
      canAdminEditScheduledDetails
      && editingTicketDetailsId === passengerNamesTicketId
    );
    const departureTime = formatTicketDepartureTime(ticket)
      || (ticket.departure_at ? formatTime(ticket.departure_at) : '—');
    const requesterProfileId = ticket.user_id || ticket.requester_id;
    const requesterProfile = userData.profiles.find((profile) => profile.id === requesterProfileId)
      || (userData.profile?.id === requesterProfileId ? userData.profile : null);
    const registeredUserProfiles = userData.profiles.filter((profile) => profile.role === 'user');
    const selectedRequesterProfile = registeredUserProfiles.find(
      (profile) => profile.id === selectedRequesterUserIdDraft
    ) || null;
    const canAdminReassignRequester = (
      userData.profile?.role === 'admin'
      && registeredUserProfiles.length > 0
      && Boolean(passengerNamesTicketId)
    );
    const isEditingRequesterAssignment = editingTicketRequesterId === passengerNamesTicketId;
    const driverProfile = userData.profiles.find((profile) => profile.id === ticket.driver_id);
    const isRejectedUserRequest = (
      userData.profile?.role === 'user'
      && ticket.user_id === userData.profile.id
      && String(ticket.status || '').toLowerCase() === 'rejected'
    );
    const isActiveTrip = ['outbound', 'at_destination', 'returning'].includes(ticket.status);
    const isAdminLiveTrip = userData.profile?.role === 'admin' && ticket.driver_id && isActiveTrip;
    const ticketPassengerNames = Array.isArray(ticket.passenger_names)
      ? ticket.passenger_names.filter((name) => typeof name === 'string' && name.trim())
      : [];
    const passengerNames = ticketPassengerNames.length
      ? ticketPassengerNames
      : Array.isArray(associatedSchedule?.passenger_names)
        ? associatedSchedule.passenger_names.filter((name) => typeof name === 'string' && name.trim())
        : [];
    const startTicketDetailsEdit = () => handleOpenTicketDetailsEdit(
      passengerNamesTicketId,
      ticketTravelDate,
      passengerCount,
      passengerNames
    );
    const latestLocation = isAdminLiveTrip
      ? userData.locations.find((location) => location.trip_schedule_id === ticket.id)
      : null;
    const driverLocation = latestLocation
      && Number.isFinite(Number(latestLocation.latitude))
      && Number.isFinite(Number(latestLocation.longitude))
      ? {
        latitude: Number(latestLocation.latitude),
        longitude: Number(latestLocation.longitude),
        recordedAt: latestLocation.recorded_at
      }
      : null;
    const isReturning = ticket.status === 'returning';

    return (
      <div
        className="modal-backdrop"
        onMouseDown={(event) => {
          if (event.target === event.currentTarget) handleCloseTicketDetails();
        }}
      >
        <section
          className={`booking-modal panel-block ticket-detail-modal${userData.profile?.role === 'user' ? ' user-booking-modal' : ''}`}
          role="dialog"
          aria-modal="true"
          aria-labelledby="ticket-detail-title"
        >
          <div className="panel-heading">
            <div>
              <span className="badge admin-badge">Trip details</span>
              <h2 id="ticket-detail-title">{title}</h2>
            </div>
            <button
              type="button"
              onClick={handleCloseTicketDetails}
              disabled={ticketDetailsEditBusy || requesterAssignmentBusy}
            >
              Close
            </button>
          </div>
          <div className="ticket-detail-grid">
            <div>
              <span className="small-label">Status</span>
              <strong>{getTripStatusLabel(ticket.status)}</strong>
            </div>
            <div>
              <span className="small-label">Requester</span>
              {isEditingRequesterAssignment ? (
                <form
                  className="ticket-passenger-names-editor"
                  onSubmit={(event) => handleSaveRequesterAssignment(event, passengerNamesTicketId)}
                >
                  <label>
                    <span>Registered User account</span>
                    <select
                      value={selectedRequesterUserIdDraft}
                      onChange={(event) => {
                        setSelectedRequesterUserIdDraft(event.target.value);
                        setRequesterAssignmentError('');
                      }}
                      required
                      disabled={requesterAssignmentBusy}
                    >
                      <option value="">Select a registered User</option>
                      {registeredUserProfiles.map((profile) => (
                        <option key={profile.id} value={profile.id}>
                          {[profile.full_name || 'Unnamed User', profile.email || profile.employee_id]
                            .filter(Boolean)
                            .join(' · ')}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label>
                    <span>Name</span>
                    <input
                      type="text"
                      value={selectedRequesterProfile?.full_name || ''}
                      placeholder="Select a User account"
                      readOnly
                    />
                  </label>
                  <label>
                    <span>Department</span>
                    <input
                      type="text"
                      value={selectedRequesterProfile?.department || ''}
                      placeholder="Select a User account"
                      readOnly
                    />
                  </label>
                  <small>This reassigns the trip only; the User’s account profile is unchanged.</small>
                  {requesterAssignmentError && (
                    <p className="form-message error-message" role="alert">
                      {requesterAssignmentError}
                    </p>
                  )}
                  <div className="ticket-passenger-names-editor-actions">
                    <button
                      type="button"
                      className="secondary-btn"
                      onClick={handleCancelRequesterAssignment}
                      disabled={requesterAssignmentBusy}
                    >
                      Cancel
                    </button>
                    <button type="submit" className="primary-btn" disabled={requesterAssignmentBusy}>
                      {requesterAssignmentBusy ? 'Saving…' : 'Save changes'}
                    </button>
                  </div>
                </form>
              ) : (
                <>
                  <div className="ticket-details-value">
                    <strong>{requesterProfile?.full_name || 'Name unavailable'}</strong>
                    {canAdminReassignRequester && (
                      <button
                        type="button"
                        className="ticket-detail-edit-action"
                        onClick={() => handleOpenRequesterAssignment(passengerNamesTicketId, requesterProfile)}
                        disabled={requesterAssignmentBusy}
                        aria-label="Choose requester account"
                      >
                        Change
                      </button>
                    )}
                  </div>
                  <small>{requesterProfile?.department || 'Department not set'}</small>
                  {requesterAssignmentMessage && (
                    <small className="form-message success-message" role="status">
                      {requesterAssignmentMessage}
                    </small>
                  )}
                </>
              )}
            </div>
            <div>
              <span className="small-label">Pickup location</span>
              <strong>{ticket.origin || 'Not provided'}</strong>
            </div>
            <div>
              <span className="small-label">Destination</span>
              <strong>{ticket.destination || 'Not provided'}</strong>
            </div>
            <div>
              <span className="small-label">Travel date</span>
              {isEditingTicketDetails ? (
                <input
                  className="ticket-details-edit-input"
                  type="date"
                  min={localDateToDateKey(new Date())}
                  value={ticketDetailsTravelDateDraft}
                  onChange={(event) => setTicketDetailsTravelDateDraft(event.target.value)}
                  disabled={ticketDetailsEditBusy}
                  required
                />
              ) : (
                <div className="ticket-details-value">
                  <strong>{formatDate(ticketTravelDate || ticket.departure_at)}</strong>
                  {canAdminEditScheduledDetails && (
                    <button
                      type="button"
                      className="ticket-detail-edit-action"
                      onClick={startTicketDetailsEdit}
                      disabled={ticketDetailsEditBusy}
                      aria-label="Edit travel date"
                    >
                      Edit
                    </button>
                  )}
                </div>
              )}
            </div>
            <div>
              <span className="small-label">Departure time</span>
              <strong>{departureTime}</strong>
            </div>
            <div>
              <span className="small-label">Passengers</span>
              {isEditingTicketDetails ? (
                <input
                  className="ticket-details-edit-input"
                  type="number"
                  min="1"
                  max="100"
                  step="1"
                  value={ticketDetailsPassengerCountDraft}
                  onChange={(event) => handleTicketDetailsPassengerCountChange(event.target.value)}
                  disabled={ticketDetailsEditBusy}
                  required
                />
              ) : (
                <div className="ticket-details-value">
                  <strong>{ticket.passenger_count ?? '—'}</strong>
                  {canAdminEditScheduledDetails && (
                    <button
                      type="button"
                      className="ticket-detail-edit-action"
                      onClick={startTicketDetailsEdit}
                      disabled={ticketDetailsEditBusy}
                      aria-label="Edit passenger count"
                    >
                      Edit
                    </button>
                  )}
                </div>
              )}
            </div>
            <div>
              <span className="small-label">Passenger names</span>
              {isEditingTicketDetails ? (
                <form
                  className="ticket-passenger-names-editor"
                  onSubmit={(event) => handleSaveScheduledTicketDetails(
                    event,
                    passengerNamesTicketId,
                    associatedSchedule?.departure_at
                  )}
                >
                  {Array.from({ length: Number(ticketDetailsPassengerCountDraft) || 0 }, (_, index) => (
                    <label key={index}>
                      <span>Passenger {index + 1}</span>
                      <input
                        type="text"
                        value={ticketDetailsPassengerNamesDraft[index] || ''}
                        onChange={(event) => {
                          const { value } = event.target;
                          setTicketDetailsPassengerNamesDraft((current) => current.map((name, nameIndex) => (
                            nameIndex === index ? value : name
                          )));
                        }}
                        maxLength={100}
                        autoComplete="off"
                        required
                        disabled={ticketDetailsEditBusy}
                      />
                    </label>
                  ))}
                  {ticketDetailsEditError && (
                    <p className="form-message error-message" role="alert">{ticketDetailsEditError}</p>
                  )}
                  <div className="ticket-passenger-names-editor-actions">
                    <button
                      type="button"
                      className="secondary-btn"
                      onClick={handleCancelTicketDetailsEdit}
                      disabled={ticketDetailsEditBusy}
                    >
                      Cancel
                    </button>
                    <button type="submit" className="primary-btn" disabled={ticketDetailsEditBusy}>
                      {ticketDetailsEditBusy ? 'Saving…' : 'Save changes'}
                    </button>
                  </div>
                </form>
              ) : (
                <>
                  <div className="ticket-details-value">
                    {passengerNames.length ? (
                      <ol className="ticket-passenger-name-list">
                        {passengerNames.map((name, index) => (
                          <li key={`${index}-${name}`}>{name}</li>
                        ))}
                      </ol>
                    ) : <strong>Not recorded</strong>}
                    {canAdminEditScheduledDetails && (
                      <button
                        type="button"
                        className="ticket-detail-edit-action"
                        onClick={startTicketDetailsEdit}
                        disabled={ticketDetailsEditBusy}
                        aria-label="Edit trip details and passenger names"
                      >
                        Edit
                      </button>
                    )}
                  </div>
                  {ticketDetailsEditMessage && (
                    <small className="form-message success-message" role="status">
                      {ticketDetailsEditMessage}
                    </small>
                  )}
                </>
              )}
            </div>
            <div>
              <span className="small-label">Purpose</span>
              <strong>{ticket.purpose || '—'}</strong>
            </div>
            {isRejectedUserRequest && (
              <div>
                <span className="small-label">Rejection reason</span>
                <strong>{ticket.rejection_reason || 'No reason was provided.'}</strong>
              </div>
            )}
            {ticket.driver_id && (
              <div>
                <span className="small-label">Driver</span>
                <strong>{ticket.driver_name || driverProfile?.full_name || 'Driver'}</strong>
              </div>
            )}
            {ticket.vehicle_plate_number && (
              <div>
                <span className="small-label">Vehicle</span>
                <strong>
                  {ticket.vehicle_plate_number}
                  {ticket.vehicle_model ? ` · ${ticket.vehicle_model}` : ''}
                </strong>
              </div>
            )}
            {isAdminLiveTrip && (
              <div className="ticket-live-status" role="status" aria-live="polite">
                <span className="small-label">Live trip status</span>
                <strong>{getTripStatusLabel(ticket.status)}</strong>
                <small>
                  {driverLocation
                    ? `Last GPS update: ${formatDate(driverLocation.recordedAt)} at ${formatTime(driverLocation.recordedAt)}`
                    : 'Waiting for the first GPS update from the Driver.'}
                </small>
              </div>
            )}
          </div>
          <section
            className={`booking-map-section ticket-detail-map${ticketMapExpanded ? ' ticket-detail-map-expanded' : ''}`}
            aria-label={isAdminLiveTrip ? 'Trip route and live Driver location' : 'Trip route map'}
          >
            <div className="ticket-detail-map-header">
              <h3>{isAdminLiveTrip ? 'Live trip map' : 'Location map'}</h3>
              <button
                type="button"
                className="secondary-btn"
                onClick={() => setTicketMapExpanded((expanded) => !expanded)}
                aria-expanded={ticketMapExpanded}
              >
                {ticketMapExpanded ? 'Exit wide view' : 'View wide'}
              </button>
            </div>
            <Suspense fallback={<p className="booking-map-placeholder">Loading map…</p>}>
              <BookingMapPicker
                pickupLocation={isReturning ? ticket.destination : ticket.origin}
                destinationLocation={isReturning ? ticket.origin : ticket.destination}
                driverLocation={driverLocation}
                readOnly
              />
            </Suspense>
          </section>
          <div className="modal-actions">
            {isRejectedUserRequest && (
              <button
                type="button"
                className="primary-btn"
                onClick={() => handleOpenTicketEdit(ticket)}
              >
                Edit and resubmit
              </button>
            )}
            {userData.profile?.role === 'admin' && ticket.driver_id && (
              <button
                type="button"
                className="secondary-btn"
                onClick={() => handleOpenScheduleEdit(ticket)}
                disabled={ticket.status !== 'scheduled'}
                title="Driver reassignment is only available before the trip starts."
              >
                {ticket.status === 'scheduled' ? 'Change Driver' : 'Driver change locked'}
              </button>
            )}
            {ticket.driver_id && (
              <button
                type="button"
                className="primary-btn"
                onClick={() => handleShowTripTicket(ticket)}
              >
                Show trip ticket
              </button>
            )}
            <button
              type="button"
              className="secondary-btn"
              onClick={handleCloseTicketDetails}
              disabled={ticketDetailsEditBusy || requesterAssignmentBusy}
            >
              Close
            </button>
          </div>
        </section>
      </div>
    );
  };

  const renderTripTicketModal = (trip) => {
    if (!trip) return null;

    const requesterProfile = userData.profiles.find((profile) => profile.id === trip.requester_id)
      || (userData.profile?.id === trip.requester_id ? userData.profile : null);
    const approverProfile = userData.profiles.find((profile) => profile.id === trip.approved_by)
      || (userData.profile?.id === trip.approved_by ? userData.profile : null);
    const ticketRecord = userData.tickets.find((ticket) => ticket.id === trip.ticket_id);
    const tripIsCompleted = trip.status === 'completed' || ticketRecord?.status === 'completed';
    const tripLogTimeOut = tripIsCompleted
      ? formatTripLogTimestamp(trip.guard_departed_at)
      : '';
    const tripLogArrival = tripIsCompleted
      ? trip.destination || ''
      : '';
    const tripLogReturn = tripIsCompleted
      ? formatTripLogTimestamp(trip.returned_at)
      : '';
    const tripLogFields = [
      { label: 'KILOMETER READING', value: '' },
      { label: 'ARRIVAL', value: tripLogArrival },
      { label: 'TIME OUT', value: tripLogTimeOut },
      { label: 'IN', value: tripLogReturn },
      { label: 'SIGNATURE', value: '' },
      { label: 'SIGNATURE', value: '' },
      { label: 'KILOMETER READING', value: '' },
      { label: 'ARRIVAL', value: tripLogArrival },
      { label: 'TIME OUT', value: tripLogTimeOut },
      { label: 'IN', value: tripLogReturn },
      { label: 'SIGNATURE', value: '' },
      { label: 'SIGNATURE', value: '' }
    ];
    const passengerNames = Array.isArray(trip.passenger_names) && trip.passenger_names.length
      ? trip.passenger_names.filter((name) => typeof name === 'string' && name.trim())
      : Array.isArray(ticketRecord?.passenger_names)
        ? ticketRecord.passenger_names.filter((name) => typeof name === 'string' && name.trim())
        : [];
    const ticketReference = ticketRecord?.ticket_code || trip.ticket_id || trip.id;
    const driverViewOnly = userData.profile?.role === 'driver';

    return (
      <div
        className="modal-backdrop trip-ticket-backdrop"
        onMouseDown={(event) => {
          if (event.target === event.currentTarget) handleCloseTripTicket();
        }}
      >
        <section
          className="booking-modal panel-block trip-ticket-modal trip-ticket-print"
          role="dialog"
          aria-modal="true"
          aria-labelledby="trip-ticket-title"
          aria-describedby="trip-ticket-print-note"
        >
          <div className="panel-heading ticket-print-toolbar">
            <span>Trip ticket preview</span>
            <button type="button" onClick={handleCloseTripTicket}>Close</button>
          </div>
          <article className="trip-ticket-form">
            <header className="trip-ticket-form-header">
              <div className="trip-ticket-form-office">
                <strong>PEOPLE'S TELEVISION NETWORK, INC.</strong>
                <span>Broadcast Complex, Visayas Avenue, Diliman, Quezon City</span>
                <span className="trip-ticket-copy-label">GASOLINE'S COPY</span>
                <h2 id="trip-ticket-title">TRIP TICKET</h2>
              </div>
              <div className="trip-ticket-form-number">
                <span>NO.:</span>
                <strong>{ticketReference}</strong>
              </div>
            </header>

            <div className="trip-ticket-form-grid">
              <div className="trip-ticket-form-field trip-ticket-form-field--full">
                <span>DATE OF TRAVEL:</span>
                <strong>{formatDate(trip.scheduled_date || trip.departure_at)}</strong>
              </div>
              <div className="trip-ticket-form-field trip-ticket-form-field--full">
                <span>DESTINATION:</span>
                <strong>{trip.destination || ''}</strong>
              </div>
              <div className="trip-ticket-form-field trip-ticket-form-field--full">
                <span>PURPOSE OF TRAVEL:</span>
                <strong>{trip.purpose || ticketRecord?.purpose || ''}</strong>
              </div>
              <div className="trip-ticket-form-field">
                <span>DURATION OF TRIP:</span>
                <strong />
              </div>
              <div className="trip-ticket-form-field">
                <span>COMPANY/PLACE TO VISIT:</span>
                <strong />
              </div>
              <div className="trip-ticket-form-field">
                <span>DIVISION/DEPARTMENT:</span>
                <strong>{requesterProfile?.department || ''}</strong>
              </div>
              <div className="trip-ticket-form-field">
                <span>VEHICLE:</span>
                <strong>{trip.vehicle_model || ''}</strong>
              </div>
              <div className="trip-ticket-form-field">
                <span>DRIVER:</span>
                <strong>{trip.driver_name || ''}</strong>
              </div>
              <div className="trip-ticket-form-field">
                <span>PLATE NO.:</span>
                <strong>{trip.vehicle_plate_number || ''}</strong>
              </div>
            </div>

            <div className="trip-ticket-passengers">
              <div className="trip-ticket-form-field">
                <span>PASSENGER(S):</span>
                <strong>{trip.passenger_count ? `${trip.passenger_count} passenger(s)` : ''}</strong>
              </div>
              <div className="trip-ticket-passenger-lines">
                {Array.from({ length: Math.max(2, passengerNames.length) }, (_, index) => (
                  <span key={index}>
                    {passengerNames[index] ? `${index + 1}. ${passengerNames[index]}` : ''}
                  </span>
                ))}
              </div>
            </div>

            <div className="trip-ticket-signoff-grid">
              <div className="trip-ticket-signoff">
                <div className="trip-ticket-form-field">
                  <span>REQUESTED BY:</span>
                  <strong>{requesterProfile?.full_name || ''}</strong>
                </div>
                <div className="trip-ticket-signature-line">SIGNATURE</div>
              </div>
              <div className="trip-ticket-signoff">
                <div className="trip-ticket-form-field">
                  <span>APPROVED BY:</span>
                  <strong>{approverProfile?.full_name || ''}</strong>
                </div>
                <div className="trip-ticket-signature-line">SIGNATURE</div>
                <div className="trip-ticket-form-field">
                  <span>PO NUMBER:</span>
                  <strong />
                </div>
              </div>
            </div>

            <p className="trip-ticket-form-note">
              <strong>NOTE:</strong> Please fill up this form completely.
            </p>

            <div className="trip-ticket-log-grid">
              {tripLogFields.map((field, index) => (
                <div className="trip-ticket-log-field" key={`${field.label}-${index}`}>
                  <span>{field.label}</span>
                  {field.value && <strong>{field.value}</strong>}
                </div>
              ))}
            </div>
          </article>

          <p id="trip-ticket-print-note" className="ticket-print-note">
            {driverViewOnly
              ? 'View the trip ticket details below.'
              : tripIsCompleted
                ? 'Trip log times are filled from recorded departure, arrival, and return events. Signatures and kilometer readings are left blank.'
                : 'Trip log times will fill after the trip is completed. Signatures and kilometer readings remain blank.'}
          </p>
          {!driverViewOnly && (
            <div className="modal-actions ticket-print-actions">
              <button type="button" className="secondary-btn" onClick={handleCloseTripTicket}>
                Close
              </button>
              <button type="button" className="primary-btn" onClick={() => window.print()}>
                Print ticket
              </button>
            </div>
          )}
        </section>
      </div>
    );
  };

  const renderGuardView = () => {
    const guardTrips = [...userData.schedules]
      .filter((trip) => trip.status !== 'cancelled')
      .sort((left, right) => (
        new Date(left.departure_at || left.scheduled_date || 0)
        - new Date(right.departure_at || right.scheduled_date || 0)
      ));
    const activeGuardTrips = guardTrips.filter((trip) => trip.status !== 'completed');
    const completedGuardTrips = guardTrips
      .filter((trip) => trip.status === 'completed')
      .sort((left, right) => (
        new Date(right.returned_at || right.departure_at || 0)
        - new Date(left.returned_at || left.departure_at || 0)
      ));
    const completedGuardTripsForDate = completedGuardTrips.filter((trip) => {
      const returnDate = trip.returned_at || trip.updated_at;
      if (!returnDate) return false;
      if (typeof returnDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(returnDate)) {
        return returnDate === guardHistoryDate;
      }
      const date = new Date(returnDate);
      return !Number.isNaN(date.getTime()) && localDateToDateKey(date) === guardHistoryDate;
    });
    const awaitingDepartureCount = activeGuardTrips.filter(
      (trip) => trip.status === 'scheduled' && !trip.guard_departed_at
    ).length;
    const activeTripCount = activeGuardTrips.filter(
      (trip) => ['outbound', 'at_destination', 'returning'].includes(trip.status)
    ).length;
    const completedTripCount = completedGuardTrips.length;
    const guardTripFilters = [
      { id: 'all', label: 'All trips', count: activeGuardTrips.length },
      {
        id: 'scheduled',
        label: 'Scheduled',
        count: activeGuardTrips.filter((trip) => trip.status === 'scheduled').length
      },
      {
        id: 'en_route',
        label: 'En route to destination',
        count: activeGuardTrips.filter((trip) => trip.status === 'outbound').length
      },
      {
        id: 'returning',
        label: 'Returning to checkpoint',
        count: activeGuardTrips.filter((trip) => trip.status === 'returning').length
      }
    ];
    const filteredGuardTrips = guardTripFilter === 'all'
      ? activeGuardTrips
      : activeGuardTrips.filter((trip) => (
        guardTripFilter === 'scheduled'
          ? trip.status === 'scheduled'
          : guardTripFilter === 'en_route'
            ? trip.status === 'outbound'
            : trip.status === 'returning'
      ));
    const normalizedGuardTripSearch = guardTripSearch.trim().toLowerCase();
    const matchesGuardTripSearch = (trip) => {
      if (!normalizedGuardTripSearch) return true;
      const ticket = userData.tickets.find((item) => item.id === trip.ticket_id);
      const driverProfile = userData.profiles.find(
        (profile) => String(profile.id) === String(trip.driver_id)
      );
      const searchableValues = [
        getField(ticket, ['ticket_code', 'ticket_number']),
        trip.ticket_id,
        trip.id,
        trip.driver_name,
        trip.driver_full_name,
        trip.driver_username,
        ticket?.driver_name,
        ticket?.driver_full_name,
        ticket?.driver_username,
        driverProfile?.full_name,
        driverProfile?.username,
        trip.vehicle_plate_number,
        ticket?.vehicle_plate_number
      ];
      return searchableValues.some((value) => (
        String(value || '').toLowerCase().includes(normalizedGuardTripSearch)
      )) || matchesTicketReferenceSearch(
        normalizedGuardTripSearch,
        ticket,
        trip
      );
    };
    const searchedGuardTrips = filteredGuardTrips.filter(matchesGuardTripSearch);
    const searchedCompletedGuardTrips = completedGuardTripsForDate.filter(matchesGuardTripSearch);
    const renderGuardTripCard = (trip, isHistory = false) => {
      const ticket = userData.tickets.find((item) => item.id === trip.ticket_id);
      const ticketCode = getField(ticket, ['ticket_code', 'ticket_number'])
        || String(trip.ticket_id || trip.id).slice(0, 12);
      const isActive = ['outbound', 'at_destination', 'returning'].includes(trip.status);

      return (
        <article className="guard-trip-card" key={trip.id}>
          <header>
            <div>
              <span className="guard-ticket-label">Trip ticket</span>
              <h3>{String(ticketCode)}</h3>
            </div>
            <span className={`guard-status status-${trip.status}`}>
              {getTripStatusLabel(trip.status)}
            </span>
          </header>

          <p className="guard-trip-route">{getRoute(trip)}</p>

          <button
            type="button"
            className="guard-view-ticket-button"
            onClick={() => handleShowTripTicket(trip)}
          >
            <FileText size={16} aria-hidden="true" />
            View approved trip ticket
          </button>

          <dl>
            <div><dt>Driver</dt><dd>{trip.driver_name || '—'}</dd></div>
            <div><dt>Vehicle</dt><dd>{trip.vehicle_plate_number || trip.vehicle_model || '—'}</dd></div>
            <div><dt>Passengers</dt><dd>{trip.passenger_count ?? '—'}</dd></div>
            <div><dt>Scheduled</dt><dd>{formatDate(trip.departure_at || trip.scheduled_date)} · {formatTime(trip.departure_at)}</dd></div>
            <div><dt>Date out</dt><dd>{formatDate(trip.guard_departed_at)}</dd></div>
            <div><dt>Time out</dt><dd>{formatTime(trip.guard_departed_at)}</dd></div>
            <div><dt>Date returned</dt><dd>{formatDate(trip.returned_at)}</dd></div>
            <div><dt>Time returned</dt><dd>{formatTime(trip.returned_at)}</dd></div>
          </dl>

          {!isHistory && trip.status === 'scheduled' ? (
            <button
              type="button"
              className="guard-confirm-button"
              disabled={workflowBusy}
              onClick={() => handleGuardTripConfirmation(trip, 'departure')}
            >
              <Check size={17} aria-hidden="true" />
              {workflowBusy ? 'Starting…' : 'Start trip & log time out'}
            </button>
          ) : !isHistory && trip.status === 'returning' ? (
            <button
              type="button"
              className="guard-confirm-button is-return"
              disabled={workflowBusy}
              onClick={() => handleGuardTripConfirmation(trip, 'return')}
            >
              <Check size={17} aria-hidden="true" />
              {workflowBusy ? 'Saving…' : 'Approve time in & log return'}
            </button>
          ) : !isHistory && isActive ? (
            <p className="guard-trip-note">
              Waiting for the Driver to start the return trip before Guard can approve time in.
            </p>
          ) : isHistory ? (
            <p className="guard-trip-note">Return confirmed and recorded.</p>
          ) : null}
        </article>
      );
    };

    return (
      <div className="guard-workspace">
        <header className="guard-header">
          <a className="guard-brand" href="#guard-overview" aria-label="PTV Guard Dashboard">
            <img src={ptvLogo} alt="PTV Philippines Television" />
            <span>Guard Dashboard</span>
          </a>
          <div className="guard-header-actions">
            <LiveClock compact />
            <button type="button" onClick={handleSignOut}>Sign out</button>
          </div>
        </header>

        <main className="guard-dashboard" id="guard-overview">
          <header className="guard-page-heading">
            <div>
              <span>VEHICLE CHECKPOINT</span>
              <h1>Approved Trip Tickets</h1>
              <p>Confirm each vehicle’s departure and return. The date and time are recorded automatically.</p>
            </div>
            <ShieldCheck size={32} aria-hidden="true" />
          </header>

          <section className="guard-summary" aria-label="Trip overview">
            <article><span>Awaiting departure</span><strong>{awaitingDepartureCount}</strong></article>
            <article><span>Currently on trip</span><strong>{activeTripCount}</strong></article>
            <article><span>Returned</span><strong>{completedTripCount}</strong></article>
          </section>

          {userData.error && <p className="guard-message is-error" role="alert">{userData.error}</p>}
          {workflowError && <p className="guard-message is-error" role="alert">{workflowError}</p>}

          <section className="guard-trip-list" aria-labelledby="guard-trip-list-title">
            <header>
              <div>
                <h2 id="guard-trip-list-title">Trips to monitor</h2>
                <p>Check the ticket and driver before confirming a departure or return.</p>
              </div>
              <span>{searchedGuardTrips.length} trip{searchedGuardTrips.length === 1 ? '' : 's'}</span>
            </header>

            <form
              className="guard-trip-search"
              role="search"
              onSubmit={(event) => {
                event.preventDefault();
                setGuardTripSearch(guardTripSearchInput.trim());
              }}
            >
              <input
                id="guard-trip-search"
                type="search"
                aria-label="Search trips by plate, driver name or username, full ticket code, or its last 4 characters"
                value={guardTripSearchInput}
                onChange={(event) => setGuardTripSearchInput(event.target.value)}
                placeholder="Plate, driver name/username, or full TKT / last 4"
              />
              <button type="submit">Search</button>
              {guardTripSearch && (
                <button
                  type="button"
                  className="guard-trip-search-clear"
                  onClick={() => {
                    setGuardTripSearchInput('');
                    setGuardTripSearch('');
                  }}
                >
                  Clear
                </button>
              )}
            </form>

            <div className="guard-trip-filters" role="group" aria-label="Filter trips by status">
              {guardTripFilters.map((filter) => (
                <button
                  type="button"
                  className={guardTripFilter === filter.id ? 'is-active' : ''}
                  aria-pressed={guardTripFilter === filter.id}
                  key={filter.id}
                  onClick={() => setGuardTripFilter(filter.id)}
                >
                  {filter.label} <span>{filter.count}</span>
                </button>
              ))}
            </div>

            {userData.loading ? (
              <p className="guard-empty-state">Loading approved trips…</p>
            ) : searchedGuardTrips.length ? (
              <div className="guard-trip-cards">
                {searchedGuardTrips.map((trip) => renderGuardTripCard(trip))}
              </div>
            ) : (
              <p className="guard-empty-state">
                {normalizedGuardTripSearch
                  ? `No trips match "${guardTripSearch}".`
                  : guardTripFilter === 'scheduled'
                  ? 'No scheduled trips need checkpoint monitoring.'
                  : guardTripFilter === 'en_route'
                    ? 'No trips are currently en route to a destination.'
                    : guardTripFilter === 'returning'
                      ? 'No drivers are currently returning to the checkpoint.'
                      : 'No trips currently need checkpoint monitoring.'}
              </p>
            )}
          </section>

          <details className="guard-history">
            <summary>
              <span>Trip history</span>
              <strong>{searchedCompletedGuardTrips.length} returned</strong>
            </summary>
            <div className="guard-history-controls">
              <label htmlFor="guard-history-date">Returned on</label>
              <input
                id="guard-history-date"
                type="date"
                max={localDateToDateKey(new Date())}
                value={guardHistoryDate}
                onChange={(event) => setGuardHistoryDate(event.target.value)}
              />
            </div>
            {searchedCompletedGuardTrips.length ? (
              <div className="guard-trip-cards">
                {searchedCompletedGuardTrips.map((trip) => renderGuardTripCard(trip, true))}
              </div>
            ) : (
              <p className="guard-empty-state">
                {normalizedGuardTripSearch
                  ? `No returned trips match "${guardTripSearch}" on ${formatDate(guardHistoryDate)}.`
                  : `No trips were returned on ${formatDate(guardHistoryDate)}. Choose another date to view saved history.`}
              </p>
            )}
          </details>

          {renderTripTicketModal(tripTicket)}
        </main>
      </div>
    );
  };

  const renderDriverView = () => {
    const assignedTrips = userData.schedules.filter((trip) => trip.driver_id === userData.profile?.id);
    const sortedAssignedTrips = [...assignedTrips].sort((left, right) => (
      new Date(right.departure_at || right.scheduled_date || right.created_at || 0)
      - new Date(left.departure_at || left.scheduled_date || left.created_at || 0)
    ));
    const normalizedDriverTicketSearch = driverTicketSearch.trim();
    const filteredDriverRequests = userData.tickets.filter((ticket) => {
      if (!normalizedDriverTicketSearch) return true;
      const linkedTrip = userData.schedules.find((trip) => trip.ticket_id === ticket.id);
      return matchesTicketReferenceSearch(normalizedDriverTicketSearch, ticket, linkedTrip);
    });
    const completedAssignedTrips = sortedAssignedTrips.filter((trip) => trip.status === 'completed');
    const getAccomplishmentDateKey = (trip) => {
      const value = trip.returned_at || trip.updated_at;
      if (!value) return '';
      if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
      const date = new Date(value);
      return Number.isNaN(date.getTime()) ? '' : localDateToDateKey(date);
    };
    const accomplishmentYears = [...new Set([
      String(new Date().getFullYear()),
      ...completedAssignedTrips
        .map(getAccomplishmentDateKey)
        .filter(Boolean)
        .map((dateKey) => dateKey.slice(0, 4))
    ])].sort((left, right) => Number(right) - Number(left));
    const filteredCompletedAssignedTrips = completedAssignedTrips.filter((trip) => {
      const dateKey = getAccomplishmentDateKey(trip);
      const year = dateKey.slice(0, 4);
      const month = dateKey.slice(5, 7);
      return (!driverAccomplishmentYear || year === driverAccomplishmentYear)
        && (!driverAccomplishmentMonth || month === driverAccomplishmentMonth);
    });
    const accomplishmentHeaders = ['Completed', 'Ticket', 'Route', 'Vehicle', 'Passengers', 'Time out', 'Returned'];
    const accomplishmentRows = filteredCompletedAssignedTrips.map((trip) => {
      const ticket = userData.tickets.find((item) => item.id === trip.ticket_id);
      const ticketReference = getField(ticket, ['ticket_code', 'ticket_number'])
        || getField(trip, ['ticket_code', 'ticket_number'])
        || String(trip.ticket_id || trip.id).slice(0, 12);
      return [
        formatDate(trip.returned_at || trip.updated_at),
        String(ticketReference),
        getRoute(trip),
        trip.vehicle_plate_number || trip.vehicle_model || '—',
        trip.passenger_count ?? '—',
        formatTime(trip.guard_departed_at),
        formatTime(trip.returned_at)
      ];
    });
    const downloadAccomplishmentFile = (content, type, filename) => {
      const blob = new Blob([content], { type });
      const downloadUrl = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = downloadUrl;
      link.download = filename;
      document.body.append(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(downloadUrl), 1000);
    };
    const handleDownloadAccomplishmentsCsv = () => {
      const csv = [
        accomplishmentHeaders,
        ...accomplishmentRows
      ].map((row) => row.map(escapeCsvCell).join(',')).join('\r\n');
      downloadAccomplishmentFile(
        `\uFEFF${csv}`,
        'text/csv;charset=utf-8',
        'driver-accomplishment-history.csv'
      );
    };
    const handleDownloadAccomplishmentsDoc = () => {
      const escapeHtml = (value) => String(value ?? '').replace(/[&<>"']/g, (character) => ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#39;'
      })[character]);
      const tableHeaders = accomplishmentHeaders.map((header) => `<th>${escapeHtml(header)}</th>`).join('');
      const tableRows = accomplishmentRows.map((row) => (
        `<tr>${row.map((cell) => `<td>${escapeHtml(cell)}</td>`).join('')}</tr>`
      )).join('');
      const documentContent = `<!doctype html><html><head><meta charset="utf-8"><title>Driver Accomplishment History</title><style>body{font-family:Arial,sans-serif;color:#19335f}h1{font-size:20px}table{border-collapse:collapse;width:100%}th,td{border:1px solid #9aa8bb;padding:6px;text-align:left}th{background:#e8eef7}</style></head><body><h1>Driver Accomplishment History</h1><table><thead><tr>${tableHeaders}</tr></thead><tbody>${tableRows}</tbody></table></body></html>`;
      downloadAccomplishmentFile(
        `\uFEFF${documentContent}`,
        'application/msword;charset=utf-8',
        'driver-accomplishment-history.doc'
      );
    };
    const activeTripCount = assignedTrips.filter(
      (trip) => ['outbound', 'at_destination', 'returning'].includes(trip.status)
    ).length;
    const unreadNotificationCount = userData.notifications.filter((item) => !item.is_read).length;
    const now = new Date();
    const todayKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    const completedTodayCount = assignedTrips.filter((trip) => (
      trip.status === 'completed'
      && String(trip.completed_at || trip.updated_at || '').slice(0, 10) === todayKey
    )).length;
    const nextScheduledTrip = assignedTrips
      .filter((trip) => trip.status === 'scheduled')
      .sort((left, right) => (
        new Date(left.departure_at || left.scheduled_date || 0)
        - new Date(right.departure_at || right.scheduled_date || 0)
      ))[0] || null;
    const assignmentTrip = activeDriverTrip
      || nextScheduledTrip
      || null;
    const assignmentStatus = assignmentTrip?.status;
    const assignmentStatusView = {
      scheduled: {
        label: 'Waiting for Guard to start trip',
        detail: 'Only a Guard can start the trip and log departure'
      },
      outbound: {
        label: 'Trip In Progress',
        detail: 'Mark Arrived when you reach the destination'
      },
      returning: {
        label: 'Waiting for Guard return confirmation',
        detail: 'A Guard must confirm and log the vehicle return'
      }
    }[assignmentStatus] || {
      label: 'Waiting for assignment',
      detail: 'Your next trip will appear here'
    };
    const navigationDestination = assignmentStatus === 'returning'
      ? assignmentTrip?.origin
      : assignmentTrip?.destination;
    const assignmentLabel = activeDriverTrip
      ? 'Active Assignment'
      : assignmentTrip
        ? String(assignmentTrip.departure_at || assignmentTrip.scheduled_date || '').slice(0, 10) === todayKey
          ? "Today's Assignment"
          : 'Next Assignment'
        : 'No Current Assignment';
    const assignmentDeparture = assignmentTrip?.departure_at || assignmentTrip?.scheduled_date;
    const assignmentLatestLocation = assignmentTrip
      ? [...userData.locations]
        .filter((location) => location.trip_schedule_id === assignmentTrip.id)
        .sort((left, right) => new Date(right.recorded_at || 0) - new Date(left.recorded_at || 0))[0]
      : null;
    const navigationOrigin = assignmentLatestLocation
      && Number.isFinite(Number(assignmentLatestLocation.latitude))
      && Number.isFinite(Number(assignmentLatestLocation.longitude))
      ? `${Number(assignmentLatestLocation.latitude)},${Number(assignmentLatestLocation.longitude)}`
      : '';
    const displayName = userData.profile?.full_name || 'Driver';
    const emergencyContactNumber = userData.adminEmergencyContactNumber
      ? String(userData.adminEmergencyContactNumber).replace(/[^\d+]/g, '')
      : '';
    const emergencyContacts = [
      ...(Array.isArray(userData.adminEmergencyNamedContacts)
        ? userData.adminEmergencyNamedContacts
        : []),
      ...(emergencyContactNumber
        ? [{
          id: 'primary',
          name: 'Admin',
          phoneNumber: userData.adminEmergencyContactNumber
        }]
        : [])
    ].filter((contact, index, contacts) => (
      contact?.phoneNumber
      && contacts.findIndex((item) => item?.phoneNumber === contact.phoneNumber) === index
    ));
    const initials = displayName
      .split(/\s+/)
      .map((part) => part[0])
      .join('')
      .slice(0, 2)
      .toUpperCase();
    const timelineIndex = {
      scheduled: 0,
      outbound: 1,
      at_destination: 2,
      returning: 3,
      completed: 4
    }[assignmentStatus] ?? -1;
    const timelineSteps = ['Assigned', 'On Route', 'Arrived', 'Returning', 'Completed'];

    return (
      <>
        <header className="driver-reference-header has-side-menu">
          <a className="driver-reference-brand" href="#overview" aria-label="PTV Driver Dashboard">
            <img src={ptvLogo} alt="PTV Philippines Television" />
            <span>Driver Dashboard</span>
          </a>
          <div className="driver-reference-actions">
            <MobileNavToggle
              isOpen={isMobileNavigationOpen}
              onClick={() => setIsMobileNavigationOpen((open) => !open)}
              controls="driver-reference-navigation"
              className="driver-mobile-nav-toggle"
            />
            <LiveClock compact />
            <button
              type="button"
              className={`driver-header-notification-trigger${isDriverNotificationsOpen ? ' active' : ''}`}
              aria-label={`Notifications; ${unreadNotificationCount} unread`}
              aria-expanded={isDriverNotificationsOpen}
              aria-controls="driver-notifications-popover"
              onClick={(event) => {
                driverNotificationsTriggerRef.current = event.currentTarget;
                setIsDriverSettingsOpen(false);
                setIsDriverNotificationsOpen((open) => !open);
              }}
            >
              <Bell size={18} aria-hidden="true" />
              {unreadNotificationCount > 0 && (
                <span className="driver-header-notification-count" aria-hidden="true">
                  {unreadNotificationCount > 9 ? '9+' : unreadNotificationCount}
                </span>
              )}
            </button>
            {isDriverNotificationsOpen && (
              <section
                className="driver-notifications-popover"
                id="driver-notifications-popover"
                ref={driverNotificationsPopoverRef}
                role="region"
                aria-label="Notifications"
              >
                <header className="driver-notifications-popover-heading">
                  <div>
                    <h2>Notifications</h2>
                    <span>{unreadNotificationCount ? `${unreadNotificationCount} unread` : 'You’re all caught up'}</span>
                  </div>
                  <div>
                    <button
                      type="button"
                      className="driver-settings-close"
                      onClick={handleMarkRemindersRead}
                      disabled={!unreadNotificationCount || userData.loading}
                    >
                      Mark read
                    </button>
                    <button
                      type="button"
                      className="driver-settings-close"
                      onClick={() => {
                        setIsDriverNotificationsOpen(false);
                        driverNotificationsTriggerRef.current?.focus();
                      }}
                    >
                      Close
                    </button>
                  </div>
                </header>
                {userData.loading ? (
                  <p className="driver-settings-intro">Loading notifications…</p>
                ) : userData.notifications.length ? (
                  <ul className="driver-notification-list">
                    {userData.notifications.slice(0, 5).map((item) => (
                      <li key={item.id} className={item.is_read ? 'is-read' : ''}>
                        <span className="driver-notification-dot" aria-hidden="true" />
                        <span><strong>{item.title}</strong><small>{item.message}</small></span>
                        <time>{formatTime(item.created_at)}</time>
                      </li>
                    ))}
                  </ul>
                ) : <p className="driver-settings-intro">No notifications yet.</p>}
              </section>
            )}
            <div className="driver-settings-menu" ref={driverSettingsPopoverRef}>
              <button
                type="button"
                className="driver-settings-trigger"
                aria-label="Settings"
                aria-expanded={isDriverSettingsOpen}
                aria-controls="driver-settings-popover"
                title="Settings"
                onClick={(event) => {
                  if (!isDriverSettingsOpen) {
                    driverSettingsTriggerRef.current = event.currentTarget;
                    setDriverNameDraft(userData.profile?.full_name || '');
                    setDriverNameError('');
                    setDriverNameSuccess('');
                    setIsEditingDriverName(false);
                  }
                  setIsDriverNotificationsOpen(false);
                  setIsDriverSettingsOpen((open) => !open);
                }}
              >
                <Settings size={17} aria-hidden="true" />
              </button>
              {isDriverSettingsOpen && (
                <section
                  className="driver-settings-popover"
                  id="driver-settings-popover"
                  role="region"
                  aria-label="Account details"
                >
                  <header className="driver-settings-popover-heading">
                    <div>
                      <h2>Account details</h2>
                      <span>Your profile information</span>
                    </div>
                    <button
                      type="button"
                      className="driver-settings-close"
                      onClick={() => {
                        setIsDriverSettingsOpen(false);
                        driverSettingsTriggerRef.current?.focus();
                      }}
                    >
                      Close
                    </button>
                  </header>
                    <p className="driver-settings-intro">Edit your full name here. Contact the Admin to update other account details.</p>
                  <dl className="driver-settings-details">
                    <div><dt>Username</dt><dd>{userData.profile?.username || 'Not provided'}</dd></div>
                      <div><dt>Full name</dt><dd>{userData.profile?.full_name || 'Not provided'}</dd></div>
                    <div><dt>Role</dt><dd>Driver</dd></div>
                    <div><dt>Phone number</dt><dd>{userData.profile?.phone_number || 'Not provided'}</dd></div>
                  </dl>
                    {driverNameSuccess && <p className="driver-name-feedback is-success" role="status">{driverNameSuccess}</p>}
                    {isEditingDriverName ? (
                      <form className="driver-name-edit-form" onSubmit={handleUpdateDriverName}>
                        <label htmlFor="driver-full-name">Full name</label>
                        <input
                          id="driver-full-name"
                          type="text"
                          autoComplete="name"
                          maxLength={120}
                          value={driverNameDraft}
                          onChange={(event) => setDriverNameDraft(event.target.value)}
                          disabled={driverNameBusy}
                          required
                        />
                        {driverNameError && <p className="driver-name-feedback is-error" role="alert">{driverNameError}</p>}
                        <div className="driver-name-edit-actions">
                          <button
                            type="button"
                            className="driver-settings-close"
                            onClick={() => {
                              setIsEditingDriverName(false);
                              setDriverNameError('');
                            }}
                            disabled={driverNameBusy}
                          >
                            Cancel
                          </button>
                          <button type="submit" className="driver-settings-save" disabled={driverNameBusy}>
                            {driverNameBusy ? 'Saving…' : 'Save name'}
                          </button>
                        </div>
                      </form>
                    ) : (
                      <button
                        type="button"
                        className="driver-settings-edit-name"
                        onClick={() => {
                          setDriverNameDraft(userData.profile?.full_name || '');
                          setDriverNameError('');
                          setDriverNameSuccess('');
                          setIsEditingDriverName(true);
                        }}
                      >
                        Edit full name
                      </button>
                    )}
                </section>
              )}
            </div>
            <div className="driver-header-profile">
              <span className="driver-header-avatar">
                {userData.profile?.avatar_url
                  ? <img src={userData.profile.avatar_url} alt="" />
                  : initials}
              </span>
              <span className="driver-header-name">
                <strong>{displayName}</strong>
                <small>Driver</small>
              </span>
            </div>
          </div>
        </header>

        {isMobileNavigationOpen && (
          <button
            type="button"
            className="driver-nav-backdrop"
            aria-label="Close navigation menu"
            onClick={() => setIsMobileNavigationOpen(false)}
          />
        )}
        <aside
          className={`driver-side-menu${isMobileNavigationOpen ? ' is-mobile-nav-open' : ''}`}
          id="driver-reference-navigation"
          aria-label="Driver navigation"
        >
              <div className="driver-side-menu-heading">
                <span>Driver Dashboard</span>
                <button
                  type="button"
                  className="mobile-nav-close"
                  aria-label="Close navigation menu"
                  onClick={() => setIsMobileNavigationOpen(false)}
                >
                  <X size={20} aria-hidden="true" />
                </button>
              </div>
              <nav>
                {[
                  { id: 'overview', label: 'Dashboard', icon: Monitor },
                  { id: 'tickets', label: 'My Trips', icon: CarFront },
                  { id: 'accomplishments', label: 'Accomplishment History', icon: History },
                  { id: 'requests', label: 'My Requests', icon: ClipboardList },
                  { id: 'personal-leave', label: 'Personal Leave', icon: Camera }
                ].map(({ id, label, icon: Icon }) => (
                  <a
                    key={id}
                    className={activeDriverNav === id ? 'active' : ''}
                    href={`#${id}`}
                    aria-label={label}
                    onClick={() => {
                      setActiveDriverNav(id);
                      setIsMobileNavigationOpen(false);
                      setIsDriverSettingsOpen(false);
                      setIsDriverNotificationsOpen(false);
                    }}
                  >
                    <Icon size={17} aria-hidden="true" />
                    <span>{label}</span>
                  </a>
                ))}
              </nav>
              <button type="button" className="driver-side-signout" aria-label="Sign out" onClick={handleSignOut}>
                <LogOut size={18} aria-hidden="true" />
                <span>Sign out</span>
              </button>
        </aside>

        {isDriverLeaveModalOpen && (
          <div
            className="modal-backdrop"
            onMouseDown={(event) => {
              if (event.target === event.currentTarget && !driverLeaveBusy) {
                setIsDriverLeaveModalOpen(false);
                driverLeaveTriggerRef.current?.focus();
              }
            }}
          >
            <section
              className="booking-modal panel-block driver-leave-modal"
              role="dialog"
              aria-modal="true"
              aria-labelledby="driver-leave-title"
            >
              <div className="panel-heading">
                <div>
                  <span className="badge admin-badge">Driver request</span>
                  <h2 id="driver-leave-title">Personal leave</h2>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setIsDriverLeaveModalOpen(false);
                    driverLeaveTriggerRef.current?.focus();
                  }}
                  disabled={driverLeaveBusy}
                >
                  Close
                </button>
              </div>
              <p className="booking-intro">
                Send your requested dates, a short reason, and a supporting photo to the Admin for review.
              </p>
              {userData.leaveRequestsError && (
                <p className="form-message error-message" role="alert">{userData.leaveRequestsError}</p>
              )}
              <form className="driver-leave-form" onSubmit={handleSubmitDriverLeaveRequest}>
                <div className="driver-leave-date-grid">
                  <label className="driver-leave-date-field">
                    <span className="driver-leave-date-label">
                      <CalendarDays size={15} aria-hidden="true" />
                      First day of leave
                    </span>
                    <input
                      type="date"
                      value={driverLeaveDraft.startDate}
                      onChange={(event) => setDriverLeaveDraft((draft) => ({
                        ...draft,
                        startDate: event.target.value,
                        endDate: draft.endDate && draft.endDate < event.target.value ? '' : draft.endDate
                      }))}
                      disabled={driverLeaveBusy}
                      required
                    />
                  </label>
                  <label className="driver-leave-date-field">
                    <span className="driver-leave-date-label">
                      <CalendarDays size={15} aria-hidden="true" />
                      Last day of leave
                    </span>
                    <input
                      type="date"
                      min={driverLeaveDraft.startDate || undefined}
                      value={driverLeaveDraft.endDate}
                      onChange={(event) => setDriverLeaveDraft((draft) => ({
                        ...draft,
                        endDate: event.target.value
                      }))}
                      disabled={driverLeaveBusy}
                      required
                    />
                  </label>
                </div>
                <label>
                  Reason
                  <textarea
                    value={driverLeaveDraft.reason}
                    onChange={(event) => setDriverLeaveDraft((draft) => ({
                      ...draft,
                      reason: event.target.value
                    }))}
                    maxLength={2000}
                    rows={3}
                    disabled={driverLeaveBusy}
                    required
                  />
                </label>
                <label htmlFor="driver-leave-evidence">Supporting image</label>
                <input
                  ref={driverLeaveFileInputRef}
                  id="driver-leave-evidence"
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  capture="environment"
                  onChange={(event) => {
                    const attachment = event.target.files?.[0] || null;
                    setDriverLeaveDraft((draft) => ({ ...draft, attachment }));
                    setDriverLeaveError('');
                  }}
                  disabled={driverLeaveBusy}
                  required
                />
                <small className="driver-leave-file-hint">
                  Use your camera or choose a JPG, PNG, or WebP image up to 5 MB.
                </small>
                {driverLeavePreviewUrl && (
                  <img
                    className="driver-leave-evidence-preview"
                    src={driverLeavePreviewUrl}
                    alt="Preview of the selected leave evidence"
                  />
                )}
                {driverLeaveError && <p className="form-message error-message" role="alert">{driverLeaveError}</p>}
                {driverLeaveSuccess && <p className="form-message success-message" role="status">{driverLeaveSuccess}</p>}
                <div className="modal-actions">
                  <button
                    type="button"
                    className="secondary-btn"
                    onClick={() => {
                      setIsDriverLeaveModalOpen(false);
                      driverLeaveTriggerRef.current?.focus();
                    }}
                    disabled={driverLeaveBusy}
                  >
                    Done
                  </button>
                  <button
                    type="submit"
                    className="primary-btn"
                    disabled={driverLeaveBusy || Boolean(userData.leaveRequestsError)}
                  >
                    {driverLeaveBusy
                      ? 'Sending…'
                      : userData.leaveRequestsError
                        ? 'Unavailable'
                        : 'Send to Admin'}
                  </button>
                </div>
              </form>
              <section className="driver-leave-history" aria-labelledby="driver-leave-history-title">
                <h3 id="driver-leave-history-title">Your recent requests</h3>
                {userData.leaveRequests.length ? (
                  <ul>
                    {userData.leaveRequests.slice(0, 5).map((request) => (
                      <li key={request.id}>
                        <span>
                          <strong>
                            {formatDate(`${request.start_date}T12:00:00`)}
                            {request.end_date !== request.start_date
                              ? ` – ${formatDate(`${request.end_date}T12:00:00`)}`
                              : ''}
                          </strong>
                          <small>{request.reason}</small>
                        </span>
                        <span className={`admin-status-tag status-${request.status}`}>
                          {request.status.replaceAll('_', ' ')}
                        </span>
                      </li>
                    ))}
                  </ul>
                ) : <p>No leave requests have been sent yet.</p>}
              </section>
            </section>
          </div>
        )}

        <main className="driver-reference-dashboard" id="overview" data-driver-page={activeDriverNav}>
          {activeDriverNav === 'tickets' && (
            <section className="driver-page-section driver-tickets-page" aria-labelledby="driver-tickets-page-title">
              <header className="driver-page-heading">
                <div>
                  <span>Driver workspace</span>
                  <h1 id="driver-tickets-page-title">My Trips</h1>
                </div>
              </header>
              <section className="driver-reference-card driver-table-card">
                <header className="driver-card-heading">
                  <div><Clock3 size={18} aria-hidden="true" /><h2>Assigned Trips</h2></div>
                </header>
                <div className="driver-table-scroll">
                  <table className="driver-reference-table">
                    <thead><tr><th>Date</th><th>Route</th><th>Vehicle</th><th>Passengers</th><th>Status</th><th>Action</th></tr></thead>
                    <tbody>
                      {userData.loading ? (
                        <tr><td colSpan="6">Loading assigned trips…</td></tr>
                      ) : sortedAssignedTrips.length ? sortedAssignedTrips.map((trip) => (
                        <tr key={trip.id}>
                          <td>{formatDate(trip.departure_at || trip.scheduled_date)}</td>
                          <td>{getRoute(trip)}</td>
                          <td>{trip.vehicle_plate_number || trip.vehicle_model || '—'}</td>
                          <td>{trip.passenger_count ?? '—'}</td>
                          <td><span className={`driver-status-chip ${['outbound', 'at_destination', 'returning'].includes(trip.status) ? 'confirmed' : getStatusClass(trip.status)}`}>{getTripStatusLabel(trip.status)}</span></td>
                          <td><button type="button" className="driver-table-link" onClick={() => handleViewTicket(trip)}>View Details</button></td>
                        </tr>
                      )) : (
                        <tr><td colSpan="6">No trips have been assigned to you yet.</td></tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </section>
            </section>
          )}

          {activeDriverNav === 'accomplishments' && (
            <section
              className="driver-page-section driver-accomplishments-page"
              aria-labelledby="driver-accomplishments-page-title"
            >
              <header className="driver-page-heading">
                <div>
                  <span>Driver workspace</span>
                  <h1 id="driver-accomplishments-page-title">Accomplishment History</h1>
                  <p>Your completed trips and return records.</p>
                </div>
              </header>
              <section className="driver-reference-card driver-table-card driver-accomplishments-card">
                <header className="driver-card-heading driver-accomplishments-card-heading">
                  <div><History size={18} aria-hidden="true" /><h2>Completed Trips</h2></div>
                  <div className="driver-accomplishments-controls">
                    <div className="driver-accomplishments-filters">
                      <label>
                        <span>Year</span>
                        <select
                          value={driverAccomplishmentYear}
                          onChange={(event) => setDriverAccomplishmentYear(event.target.value)}
                        >
                          <option value="">All years</option>
                          {accomplishmentYears.map((year) => <option key={year} value={year}>{year}</option>)}
                        </select>
                      </label>
                      <label>
                        <span>Monthly</span>
                        <select
                          value={driverAccomplishmentMonth}
                          onChange={(event) => setDriverAccomplishmentMonth(event.target.value)}
                        >
                          <option value="">All months</option>
                          {Array.from({ length: 12 }, (_, index) => {
                            const month = String(index + 1).padStart(2, '0');
                            const label = new Intl.DateTimeFormat('en', { month: 'long' })
                              .format(new Date(2020, index, 1));
                            return <option key={month} value={month}>{label}</option>;
                          })}
                        </select>
                      </label>
                      <button
                        type="button"
                        className="driver-text-action"
                        onClick={() => {
                          setDriverAccomplishmentYear('');
                          setDriverAccomplishmentMonth('');
                        }}
                        disabled={!driverAccomplishmentYear && !driverAccomplishmentMonth}
                      >
                        Clear
                      </button>
                    </div>
                    <div className="driver-accomplishments-heading-actions">
                      <span>{filteredCompletedAssignedTrips.length} of {completedAssignedTrips.length} trips</span>
                      <button
                        type="button"
                        className="driver-text-action"
                        onClick={handleDownloadAccomplishmentsCsv}
                        disabled={userData.loading || !filteredCompletedAssignedTrips.length}
                        aria-label="Download accomplishments as CSV"
                      >
                        <Download size={14} aria-hidden="true" />
                        CSV
                      </button>
                      <button
                        type="button"
                        className="driver-text-action"
                        onClick={handleDownloadAccomplishmentsDoc}
                        disabled={userData.loading || !filteredCompletedAssignedTrips.length}
                        aria-label="Download accomplishments as Word document"
                      >
                        <FileText size={14} aria-hidden="true" />
                        Word
                      </button>
                    </div>
                  </div>
                </header>
                <div className="driver-table-scroll">
                  <table className="driver-reference-table">
                    <thead>
                      <tr>
                        <th>Completed</th>
                        <th>Ticket</th>
                        <th>Route</th>
                        <th>Vehicle</th>
                        <th>Passengers</th>
                        <th>Time out</th>
                        <th>Returned</th>
                        <th>Action</th>
                      </tr>
                    </thead>
                    <tbody>
                      {userData.loading ? (
                        <tr><td colSpan="8">Loading accomplishment history…</td></tr>
                      ) : filteredCompletedAssignedTrips.length ? filteredCompletedAssignedTrips.map((trip, index) => {
                        const [
                          completed,
                          ticketReference,
                          route,
                          vehicle,
                          passengers,
                          timeOut,
                          returned
                        ] = accomplishmentRows[index];
                        return (
                          <tr key={trip.id}>
                            <td>{completed}</td>
                            <td>{ticketReference}</td>
                            <td>{route}</td>
                            <td>{vehicle}</td>
                            <td>{passengers}</td>
                            <td>{timeOut}</td>
                            <td>{returned}</td>
                            <td>
                              <button
                                type="button"
                                className="driver-table-link"
                                onClick={() => handleViewTicket(trip)}
                              >
                                View ticket
                              </button>
                            </td>
                          </tr>
                        );
                      }) : (
                        <tr>
                          <td colSpan="8">
                            {completedAssignedTrips.length
                              ? 'No completed trips match these date filters.'
                              : 'Completed trips will appear here.'}
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </section>
            </section>
          )}

          {activeDriverNav === 'requests' && (
            <section className="driver-page-section driver-requests-page" aria-labelledby="driver-requests-page-title">
              <header className="driver-page-heading">
                <div>
                  <span>Driver workspace</span>
                  <h1 id="driver-requests-page-title">My Requests</h1>
                </div>
              </header>
              <section className="driver-reference-card driver-table-card driver-requests-card">
                <header className="driver-card-heading">
                  <div><ClipboardList size={18} aria-hidden="true" /><h2>Trip Requests</h2></div>
                </header>
                <label className="driver-request-search">
                  <Search size={16} aria-hidden="true" />
                  <input
                    type="search"
                    value={driverTicketSearch}
                    onChange={(event) => setDriverTicketSearch(event.target.value)}
                    placeholder="Search by full TKT code or last 4 characters"
                    aria-label="Search trip requests by full ticket code or last 4 characters"
                  />
                </label>
                <div className="driver-table-scroll">
                  <table className="driver-reference-table">
                    <thead><tr><th>Request</th><th>Travel Date</th><th>Route</th><th>Passengers</th><th>Status</th><th>Action</th></tr></thead>
                    <tbody>
                      {userData.loading ? (
                        <tr><td colSpan="6">Loading your requests…</td></tr>
                      ) : filteredDriverRequests.length ? filteredDriverRequests.map((ticket) => {
                        const ticketId = getField(ticket, ['ticket_code', 'ticket_number', 'id']);
                        const linkedTrip = userData.schedules.find((trip) => trip.ticket_id === ticket.id);
                        return (
                          <tr key={ticket.id}>
                            <td>{String(ticketId || '—').slice(0, 12)}</td>
                            <td>{formatDate(ticket.travel_date || ticket.scheduled_date || ticket.created_at)}{formatTicketDepartureTime(ticket) ? ` · ${formatTicketDepartureTime(ticket)}` : ''}</td>
                            <td>{getRoute(linkedTrip || ticket)}</td>
                            <td>{ticket.passenger_count ?? '—'}</td>
                            <td><span className={`driver-status-chip ${getStatusClass(ticket.status)}`}>{ticket.status || '—'}</span></td>
                            <td>
                              <button type="button" className="driver-table-link" onClick={() => handleViewTicket(ticket)}>View Details</button>
                              {String(ticket.status).toLowerCase() === 'pending' && (
                                <button type="button" className="driver-table-link" onClick={() => handleOpenTicketEdit(ticket)}>Edit</button>
                              )}
                            </td>
                          </tr>
                        );
                      }) : (
                        <tr>
                          <td colSpan="6">
                            {userData.tickets.length
                              ? `No trip requests match "${driverTicketSearch.trim()}".`
                              : 'No trip requests have been submitted from this account.'}
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </section>
            </section>
          )}

          {activeDriverNav === 'personal-leave' && (
            <section className="driver-page-section driver-personal-leave-page" aria-labelledby="driver-personal-leave-page-title">
              <header className="driver-page-heading">
                <div>
                  <span>Driver request</span>
                  <h1 id="driver-personal-leave-page-title">Personal Leave</h1>
                </div>
              </header>
              <section className="driver-reference-card driver-leave-page-card">
                <p className="booking-intro">
                  Send your requested dates, a short reason, and a supporting photo to the Admin for review.
                </p>
                {userData.leaveRequestsError && (
                  <p className="form-message error-message" role="alert">{userData.leaveRequestsError}</p>
                )}
                <form className="driver-leave-form" onSubmit={handleSubmitDriverLeaveRequest}>
                  <div className="driver-leave-date-grid">
                    <label className="driver-leave-date-field">
                      <span className="driver-leave-date-label">
                        <CalendarDays size={15} aria-hidden="true" />
                        First day of leave
                      </span>
                      <input
                        type="date"
                        value={driverLeaveDraft.startDate}
                        onChange={(event) => setDriverLeaveDraft((draft) => ({
                          ...draft,
                          startDate: event.target.value,
                          endDate: draft.endDate && draft.endDate < event.target.value ? '' : draft.endDate
                        }))}
                        disabled={driverLeaveBusy}
                        required
                      />
                    </label>
                    <label className="driver-leave-date-field">
                      <span className="driver-leave-date-label">
                        <CalendarDays size={15} aria-hidden="true" />
                        Last day of leave
                      </span>
                      <input
                        type="date"
                        min={driverLeaveDraft.startDate || undefined}
                        value={driverLeaveDraft.endDate}
                        onChange={(event) => setDriverLeaveDraft((draft) => ({ ...draft, endDate: event.target.value }))}
                        disabled={driverLeaveBusy}
                        required
                      />
                    </label>
                  </div>
                  <label>
                    Reason
                    <textarea
                      value={driverLeaveDraft.reason}
                      onChange={(event) => setDriverLeaveDraft((draft) => ({ ...draft, reason: event.target.value }))}
                      maxLength={2000}
                      rows={4}
                      disabled={driverLeaveBusy}
                      required
                    />
                  </label>
                  <label htmlFor="driver-leave-evidence-page">Supporting image</label>
                  <input
                    ref={driverLeaveFileInputRef}
                    id="driver-leave-evidence-page"
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    capture="environment"
                    onChange={(event) => {
                      const attachment = event.target.files?.[0] || null;
                      setDriverLeaveDraft((draft) => ({ ...draft, attachment }));
                      setDriverLeaveError('');
                    }}
                    disabled={driverLeaveBusy}
                    required
                  />
                  <small className="driver-leave-file-hint">Use your camera or choose a JPG, PNG, or WebP image up to 5 MB.</small>
                  {driverLeavePreviewUrl && (
                    <img className="driver-leave-evidence-preview" src={driverLeavePreviewUrl} alt="Preview of the selected leave evidence" />
                  )}
                  {driverLeaveError && <p className="form-message error-message" role="alert">{driverLeaveError}</p>}
                  {driverLeaveSuccess && <p className="form-message success-message" role="status">{driverLeaveSuccess}</p>}
                  <button type="submit" className="primary-btn" disabled={driverLeaveBusy || Boolean(userData.leaveRequestsError)}>
                    {driverLeaveBusy ? 'Sending…' : userData.leaveRequestsError ? 'Unavailable' : 'Send to Admin'}
                  </button>
                </form>
                <section className="driver-leave-history" aria-labelledby="driver-leave-history-title">
                  <h3 id="driver-leave-history-title">Your recent requests</h3>
                  {userData.leaveRequests.length ? (
                    <ul>
                      {userData.leaveRequests.slice(0, 10).map((request) => (
                        <li key={request.id}>
                          <span>
                            <strong>
                              {formatDate(`${request.start_date}T12:00:00`)}
                              {request.end_date !== request.start_date ? ` – ${formatDate(`${request.end_date}T12:00:00`)}` : ''}
                            </strong>
                            <small>{request.reason}</small>
                          </span>
                          <span className={`admin-status-tag status-${request.status}`}>{request.status.replaceAll('_', ' ')}</span>
                        </li>
                      ))}
                    </ul>
                  ) : <p>No leave requests have been sent yet.</p>}
                </section>
              </section>
            </section>
          )}

          <section
            className="driver-assignment-hero"
            style={{ backgroundImage: `linear-gradient(90deg, rgba(238, 245, 255, .2), rgba(238, 245, 255, .02)), url("${driverBackdrop}")` }}
            id="assignment"
          >
            <div className="driver-hero-scene" aria-hidden="true">
              <img className="driver-hero-vehicle" src={driverVehicle} alt="" />
              <div className="driver-hero-side-note">
                <strong>PEOPLE<br />INFORMATION<br />NATION<br />SERVICE</strong>
                <span className="ptv-color-stripe" aria-hidden="true"><i /><i /><i /></span>
              </div>
            </div>
            <section className="driver-assignment-card" aria-label="Today's trip assignment">
              <div className="driver-assignment-heading">
                <div>
                  <div className="driver-assignment-eyebrow">
                    <CalendarDays size={17} aria-hidden="true" />
                    <strong>{assignmentLabel}</strong>
                    <span>{new Intl.DateTimeFormat('en', {
                      weekday: 'long',
                      month: 'long',
                      day: 'numeric',
                      year: 'numeric'
                    }).format(assignmentDeparture ? new Date(assignmentDeparture) : now)}</span>
                  </div>
                  <h1>{assignmentTrip ? getDriverAssignmentRoute(assignmentTrip) : 'No trip scheduled'}</h1>
                </div>
                <span className={`driver-assignment-status ${assignmentTrip ? `status-${assignmentStatus}` : 'status-idle'}`}>
                  <i aria-hidden="true" />
                  {assignmentTrip ? getTripStatusLabel(assignmentStatus) : 'Ready for assignment'}
                </span>
              </div>

              <div className="driver-assignment-meta">
                <div>
                  <CarFront size={22} aria-hidden="true" />
                  <span><small>Vehicle</small><strong>{assignmentTrip?.vehicle_plate_number || assignmentTrip?.vehicle_model || 'Not assigned'}</strong><em>{assignmentTrip?.vehicle_model || 'Vehicle details pending'}</em></span>
                </div>
                <div>
                  <UsersRound size={22} aria-hidden="true" />
                  <span><small>Passengers</small><strong>{assignmentTrip?.passenger_count ?? '—'}</strong></span>
                </div>
                <div>
                  <Clock3 size={22} aria-hidden="true" />
                  <span><small>Departure</small><strong>{formatTime(assignmentDeparture)}</strong><em>{assignmentDeparture ? formatDate(assignmentDeparture) : 'Time not set'}</em></span>
                </div>
              </div>

              <div className="driver-assignment-actions">
                {assignmentStatus === 'at_destination' ? (
                  <button
                    type="button"
                    className="driver-action-button is-primary"
                    disabled={workflowBusy}
                    onClick={() => handleDriverTripStatus(assignmentTrip, 'returning')}
                  >
                    <CarFront size={19} aria-hidden="true" />
                    <span><strong>{workflowBusy ? 'Updating…' : 'Start Return Trip'}</strong><small>Begin return to the checkpoint</small></span>
                  </button>
                ) : (
                  <div className="driver-action-button is-primary is-status" role="status">
                    <CarFront size={19} aria-hidden="true" />
                    <span>
                      <strong>{assignmentStatusView.label}</strong>
                      <small>{assignmentStatusView.detail}</small>
                    </span>
                  </div>
                )}
                {navigationDestination ? (
                  <a
                    className="driver-action-button is-navigation"
                    href={getGoogleMapsDirectionsUrl(navigationDestination, navigationOrigin)}
                    target="_blank"
                    rel="noreferrer"
                  >
                    <MapPin size={19} aria-hidden="true" />
                    <span><strong>Open Navigation</strong><small>View route in Maps</small></span>
                  </a>
                ) : (
                  <button type="button" className="driver-action-button is-navigation" disabled>
                    <MapPin size={19} aria-hidden="true" />
                    <span><strong>Open Navigation</strong><small>Available during an active trip</small></span>
                  </button>
                )}
                {assignmentStatus === 'outbound' && (
                  <button
                    type="button"
                    className="driver-action-button is-arrival"
                    disabled={workflowBusy || arrivalPending}
                    onClick={() => handleDriverTripStatus(assignmentTrip, 'at_destination')}
                  >
                    <Check size={19} aria-hidden="true" />
                    <span><strong>{arrivalPending ? 'Confirming…' : 'Mark Arrived'}</strong><small>Confirm arrival at destination</small></span>
                  </button>
                )}
                {assignmentTrip?.vehicle_id
                  && userData.vehicles.find((vehicle) => vehicle.id === assignmentTrip.vehicle_id)?.status === 'under_maintenance'
                  ? (
                    <button
                      type="button"
                      className="driver-action-button is-maintenance-fixed"
                      disabled={workflowBusy || maintenanceBusy}
                      onClick={handleMaintenanceFixed}
                    >
                      <Check size={19} aria-hidden="true" />
                      <span>
                        <strong>{maintenanceBusy ? 'Updating…' : 'Maintenance Fixed'}</strong>
                        <small>Clear the vehicle maintenance warning</small>
                      </span>
                    </button>
                  )
                  : (
                    <button
                      type="button"
                      className="driver-action-button is-maintenance"
                      disabled={!assignmentTrip?.vehicle_id || workflowBusy || maintenanceBusy}
                      onClick={() => {
                        setMaintenanceError('');
                        setMaintenanceReason('Flat tire');
                        setMaintenanceNote('');
                        setIsMaintenanceModalOpen(true);
                      }}
                    >
                      <Wrench size={19} aria-hidden="true" />
                      <span>
                        <strong>Under Maintenance</strong>
                        <small>Report flat tire, no fuel, or vehicle issue</small>
                      </span>
                    </button>
                  )}
              </div>
            </section>
          </section>

          {workflowError && <p className="form-message error-message driver-dashboard-message" role="alert">{workflowError}</p>}
          {locationError && <p className="form-message error-message driver-dashboard-message" role="alert">{locationError}</p>}
          {arrivalError && <p className="form-message error-message driver-dashboard-message" role="alert">{arrivalError}</p>}

          <section className="driver-reference-stats" aria-label="Driver trip overview">
            {[
              { label: 'Assigned Trips', value: assignedTrips.length, icon: FileText, tone: 'blue', target: '#tickets' },
              { label: 'Active Trips', value: activeTripCount, icon: CarFront, tone: 'green', target: '#active-trip' },
              { label: 'Completed Today', value: completedTodayCount, icon: Check, tone: 'yellow', target: '#recent-trips' },
              { label: 'New Alerts', value: unreadNotificationCount, icon: Bell, tone: 'red', target: '#notifications' }
            ].map(({ label, value, icon: Icon, tone, target }) => (
              <a className={`driver-reference-stat tone-${tone}`} href={target} key={label}>
                <span className="driver-reference-stat-icon"><Icon size={20} aria-hidden="true" /></span>
                <span><small>{label}</small><strong>{value}</strong></span>
                <span className="driver-stat-chevron" aria-hidden="true">›</span>
              </a>
            ))}
          </section>

          <section className="driver-reference-content">
            <section className="driver-reference-card driver-trip-details-card" id="active-trip">
              <header className="driver-card-heading">
                <div><UsersRound size={18} aria-hidden="true" /><h2>{activeDriverTrip ? 'Active Trip Details' : 'Trip Details'}</h2></div>
                {assignmentTrip && <span className="driver-trip-number">Trip {String(assignmentTrip.ticket_id || assignmentTrip.id).slice(0, 12)}</span>}
              </header>
              {assignmentTrip ? (
                <div className="driver-trip-details-layout">
                  <ol className="driver-trip-timeline" aria-label="Trip progress">
                    {timelineSteps.map((step, index) => {
                      const isComplete = index < timelineIndex
                        || (assignmentStatus === 'completed' && index === timelineIndex);
                      const isCurrent = index === timelineIndex && assignmentStatus !== 'completed';
                      return (
                        <li
                          className={`${isComplete ? 'is-complete' : ''}${isCurrent ? ' is-current' : ''}`}
                          key={step}
                          aria-current={isCurrent ? 'step' : undefined}
                        >
                          <span className="driver-timeline-marker">{isComplete ? <Check size={12} aria-hidden="true" /> : null}</span>
                          <span><strong>{step}</strong><small>{isCurrent ? 'In progress' : isComplete ? 'Complete' : 'Pending'}</small></span>
                        </li>
                      );
                    })}
                  </ol>
                  <div className="driver-trip-facts">
                    <div><MapPin size={17} aria-hidden="true" /><span><small>Origin</small><strong>{assignmentTrip.origin || 'Not set'}</strong></span></div>
                    <div><MapPin size={17} aria-hidden="true" /><span><small>Destination</small><strong>{assignmentTrip.destination || 'Not set'}</strong></span></div>
                    <div><CarFront size={17} aria-hidden="true" /><span><small>Vehicle</small><strong>{assignmentTrip.vehicle_plate_number || assignmentTrip.vehicle_model || 'Not assigned'}</strong><em>{assignmentTrip.vehicle_model || ''}</em></span></div>
                    <div><UsersRound size={17} aria-hidden="true" /><span><small>Passengers</small><strong>{assignmentTrip.passenger_count ?? '—'}</strong></span></div>
                    <div className="driver-trip-departure-fact"><Clock3 size={17} aria-hidden="true" /><span><small>Departure</small><strong>{formatTime(assignmentDeparture)}</strong><em>{assignmentDeparture ? formatDate(assignmentDeparture) : 'Not set'}</em></span></div>
                  </div>
                </div>
              ) : (
                <div className="driver-reference-empty">
                  <CarFront size={24} aria-hidden="true" />
                  <strong>No trip is assigned yet</strong>
                  <span>Assigned trips and progress details will appear here.</span>
                </div>
              )}
              <p className="driver-location-note">
                {activeDriverTrip
                  ? activeDriverTrip.status === 'outbound'
                    ? `Location sharing is active. Arrival is confirmed automatically within ${DRIVER_ARRIVAL_RADIUS_METERS} m.`
                    : 'Location sharing is active while this trip is in progress.'
                  : 'Location sharing begins when you start an assigned trip.'}
              </p>
            </section>

            <section className="driver-reference-card driver-live-map-card">
              <header className="driver-card-heading">
                <div><MapPinned size={18} aria-hidden="true" /><h2>Live Route</h2></div>
                {navigationDestination && (
                  <a href={getGoogleMapsDirectionsUrl(navigationDestination, navigationOrigin)} target="_blank" rel="noreferrer">
                    Open in Maps <span aria-hidden="true">↗</span>
                  </a>
                )}
              </header>
              {userData.loading ? (
                <p className="driver-reference-empty">Loading live route…</p>
              ) : activeDriverTrip ? (
                <Suspense fallback={<p className="driver-reference-empty">Loading route map…</p>}>
                  <LiveTripsMap
                    key={`driver-live-map-${liveMaintenanceUpdateKey}`}
                    schedules={activeDriverSchedules}
                    locations={userData.locations}
                    profiles={userData.profiles}
                    vehicles={userData.vehicles}
                  />
                </Suspense>
              ) : (
                <div className="driver-map-placeholder">
                  <MapPin size={26} aria-hidden="true" />
                  <strong>Your route will appear here</strong>
                  <span>Start an assigned trip to view live tracking.</span>
                </div>
              )}
            </section>

            <aside className="driver-reference-side">
              <section className="driver-reference-card driver-info-card" id="profile">
                <header className="driver-card-heading">
                  <div><UserRound size={18} aria-hidden="true" /><h2>Driver Information</h2></div>
                </header>
                <div className="driver-info-summary">
                  <span className="driver-info-avatar">{initials}</span>
                  <span><strong>{displayName}</strong><small>Driver</small><em><i /> Online</em></span>
                </div>
                <dl className="driver-info-list">
                  <div><dt>Contact Number</dt><dd>{userData.profile?.phone_number || 'Not provided'}</dd></div>
                  <div><dt>Trip Status</dt><dd>{activeDriverTrip ? getTripStatusLabel(activeDriverTrip.status) : 'Available'}</dd></div>
                </dl>
              </section>

              <section className="driver-reference-card driver-notifications-card" id="notifications">
                <header className="driver-card-heading">
                  <div><Bell size={18} aria-hidden="true" /><h2>Recent Notifications</h2></div>
                  <button
                    type="button"
                    className="driver-text-action"
                    onClick={handleMarkRemindersRead}
                    disabled={!unreadNotificationCount}
                  >
                    Mark read
                  </button>
                </header>
                {userData.notifications.length ? (
                  <ul className="driver-notification-list">
                    {userData.notifications.slice(0, 4).map((item) => (
                      <li key={item.id} className={item.is_read ? 'is-read' : ''}>
                        <span className="driver-notification-dot" aria-hidden="true" />
                        <span><strong>{item.title}</strong><small>{item.message}</small></span>
                        <time>{formatTime(item.created_at)}</time>
                      </li>
                    ))}
                  </ul>
                ) : <p className="driver-panel-empty">No notifications yet.</p>}
              </section>

              <section className="driver-reference-card driver-emergency-card">
                <header className="driver-card-heading">
                  <div><Bell size={18} aria-hidden="true" /><h2>Emergency Contacts</h2></div>
                </header>
                {userData.adminEmergencyContactError ? (
                  <p role="alert">{userData.adminEmergencyContactError}</p>
                ) : emergencyContacts.length ? (
                  <div className="named-emergency-list">
                    {emergencyContacts.map((contact) => {
                      const phoneNumber = String(contact.phoneNumber || '').replace(/[^\d+]/g, '');
                      const contactName = String(contact.name || 'Admin');
                      return (
                        <div className="driver-emergency-contact" key={contact.id || `${contactName}-${phoneNumber}`}>
                          <span>
                            {contactName}:{' '}
                            <a href={`tel:${phoneNumber}`}>{contact.phoneNumber}</a>
                          </span>
                          <a
                            className="driver-emergency-call"
                            href={`tel:${phoneNumber}`}
                            aria-label={`Call ${contactName} at ${contact.phoneNumber}`}
                          >
                            Call
                          </a>
                        </div>
                      );
                    })}
                    <small>Contact the Admin or a named emergency number for assistance.</small>
                  </div>
                ) : (
                  <>
                    <p>No Admin emergency contact has been saved yet.</p>
                    <small>Update the phone number in Admin Profile, then refresh this page.</small>
                  </>
                )}
              </section>
            </aside>
          </section>

          <section className="driver-reference-card driver-table-card" id="tickets">
            <header className="driver-card-heading">
              <div><Clock3 size={18} aria-hidden="true" /><h2>Recent Trips</h2></div>
              <a href="#requests">My Requests <span aria-hidden="true">↗</span></a>
            </header>
            <div className="driver-table-scroll">
              <table className="driver-reference-table">
                <thead>
                  <tr><th>Date</th><th>Route</th><th>Vehicle</th><th>Passengers</th><th>Status</th><th>Action</th></tr>
                </thead>
                <tbody>
                  {userData.loading ? (
                    <tr><td colSpan="6">Loading assigned trips…</td></tr>
                  ) : sortedAssignedTrips.length ? sortedAssignedTrips.slice(0, 5).map((trip) => (
                    <tr key={trip.id}>
                      <td>{formatDate(trip.departure_at || trip.scheduled_date)}</td>
                      <td>{getRoute(trip)}</td>
                      <td>{trip.vehicle_plate_number || trip.vehicle_model || '—'}</td>
                      <td>{trip.passenger_count ?? '—'}</td>
                      <td><span className={`driver-status-chip ${['outbound', 'at_destination', 'returning'].includes(trip.status) ? 'confirmed' : getStatusClass(trip.status)}`}>{getTripStatusLabel(trip.status)}</span></td>
                      <td><button type="button" className="driver-table-link" onClick={() => handleViewTicket(trip)}>View Details</button></td>
                    </tr>
                  )) : (
                    <tr><td colSpan="6">No trips have been assigned to you yet.</td></tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>

          <section className="driver-reference-card driver-table-card driver-requests-card" id="requests">
            <header className="driver-card-heading">
              <div><ClipboardList size={18} aria-hidden="true" /><h2>My Requests</h2></div>
            </header>
            <div className="driver-table-scroll">
              <table className="driver-reference-table">
                <thead>
                  <tr><th>Request</th><th>Travel Date</th><th>Route</th><th>Passengers</th><th>Status</th><th>Action</th></tr>
                </thead>
                <tbody>
                  {userData.loading ? (
                    <tr><td colSpan="6">Loading your requests…</td></tr>
                  ) : userData.tickets.length ? userData.tickets.slice(0, 5).map((ticket) => {
                    const ticketId = getField(ticket, ['ticket_number', 'ticket_code', 'id']);
                    const linkedTrip = userData.schedules.find((trip) => trip.ticket_id === ticket.id);
                    return (
                      <tr key={ticket.id}>
                        <td>{String(ticketId || '—').slice(0, 12)}</td>
                        <td>
                          {formatDate(ticket.travel_date || ticket.scheduled_date || ticket.created_at)}
                          {formatTicketDepartureTime(ticket) ? ` · ${formatTicketDepartureTime(ticket)}` : ''}
                        </td>
                        <td>{getRoute(linkedTrip || ticket)}</td>
                        <td>{ticket.passenger_count ?? '—'}</td>
                        <td><span className={`driver-status-chip ${getStatusClass(ticket.status)}`}>{ticket.status || '—'}</span></td>
                        <td>
                          <button type="button" className="driver-table-link" onClick={() => handleViewTicket(ticket)}>View Details</button>
                          {String(ticket.status).toLowerCase() === 'pending' && (
                            <button type="button" className="driver-table-link" onClick={() => handleOpenTicketEdit(ticket)}>Edit</button>
                          )}
                        </td>
                      </tr>
                    );
                  }) : (
                    <tr><td colSpan="6">No trip requests have been submitted from this account.</td></tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>

          <footer className="driver-reference-footer">
            <span>Travel Safe. Deliver the Story.</span>
            <img src={ptvLogo} alt="PTV Philippines Television" />
          </footer>
        </main>
        {isMaintenanceModalOpen && (
          <div
            className="modal-backdrop"
            onMouseDown={(event) => {
              if (event.target === event.currentTarget && !maintenanceBusy) setIsMaintenanceModalOpen(false);
            }}
          >
            <section
              className="booking-modal panel-block maintenance-modal"
              role="dialog"
              aria-modal="true"
              aria-labelledby="maintenance-modal-title"
            >
              <div className="panel-heading">
                <div>
                  <span className="badge admin-badge">Vehicle issue</span>
                  <h2 id="maintenance-modal-title">Report under maintenance</h2>
                </div>
                <button type="button" onClick={() => setIsMaintenanceModalOpen(false)} disabled={maintenanceBusy}>Close</button>
              </div>
              <p className="booking-intro">
                Report why this vehicle cannot continue. Admins and Drivers will see the vehicle maintenance status.
              </p>
              <form className="app-form" onSubmit={handleReportVehicleMaintenance}>
                <label>
                  Maintenance reason
                  <select
                    value={maintenanceReason}
                    onChange={(event) => setMaintenanceReason(event.target.value)}
                    disabled={maintenanceBusy}
                    required
                  >
                    <option>Flat tire</option>
                    <option>No fuel</option>
                    <option>Engine problem</option>
                    <option>Battery problem</option>
                    <option>Brake issue</option>
                    <option>Accident / damage</option>
                    <option>Other vehicle issue</option>
                  </select>
                </label>
                <label>
                  Additional details
                  <textarea
                    value={maintenanceNote}
                    onChange={(event) => setMaintenanceNote(event.target.value)}
                    maxLength={500}
                    rows={4}
                    placeholder="Describe the problem or current location..."
                    disabled={maintenanceBusy}
                  />
                </label>
                {maintenanceError && <p className="form-message error-message" role="alert">{maintenanceError}</p>}
                <div className="modal-actions">
                  <button type="button" className="secondary-btn" onClick={() => setIsMaintenanceModalOpen(false)} disabled={maintenanceBusy}>
                    Cancel
                  </button>
                  <button type="submit" className="primary-btn" disabled={maintenanceBusy}>
                    {maintenanceBusy ? 'Reporting…' : 'Report maintenance'}
                  </button>
                </div>
              </form>
            </section>
          </div>
        )}
        {renderTicketDetailsModal(viewingTicket)}
        {renderTripTicketModal(tripTicket)}
      </>
    );
  };

  const renderAdminView = () => {
    const pendingTickets = userData.tickets.filter((ticket) => ticket.status === 'pending');
    const seenTicketRequestIds = new Set(
      adminSeenTicketRequestsByProfile[userData.profile?.id] || []
    );
    const unseenPendingTickets = pendingTickets.filter((ticket) => !seenTicketRequestIds.has(ticket.id));
    const handleReviewPendingTickets = () => {
      handleOpenAdminSection('schedules', scheduledTrips.length + pendingTickets.length);
      handleMarkAdminTicketRequestsSeen(unseenPendingTickets.map((ticket) => ticket.id));
      updateAdminMapExpanded(false);
    };
    const liveTripCount = userData.schedules.filter(
      (trip) => ['outbound', 'at_destination', 'returning'].includes(trip.status)
    ).length;
    const activeVehicleIds = getActiveVehicleIds(userData.schedules);
    const availableVehicles = userData.vehicles.filter(
      (vehicle) => isVehicleAvailableForAssignment(vehicle, activeVehicleIds)
    );
    const availableAssignmentVehicles = getAvailableVehiclesForDate(
      userData.vehicles,
      userData.schedules,
      assignmentDraft.departureAt.slice(0, 10)
    );
    const availableAssignmentVehicleIds = new Set(
      availableAssignmentVehicles.map((vehicle) => vehicle.id)
    );
    const assignedVehicleTrips = userData.schedules
      .filter((trip) => (
        assignedVehicleScheduleStatuses.has(trip.status)
        && Boolean(trip.vehicle_id)
      ))
      .map((trip) => ({
        trip,
        vehicle: userData.vehicles.find((vehicle) => vehicle.id === trip.vehicle_id)
      }))
      .filter((assignment) => Boolean(assignment.vehicle))
      .sort((left, right) => (
        new Date(left.trip.departure_at || left.trip.scheduled_date || 0)
        - new Date(right.trip.departure_at || right.trip.scheduled_date || 0)
      ));
    const availableAssignmentDrivers = getAvailableDriversForDate(
      userData.drivers,
      userData.schedules,
      assignmentDraft.departureAt.slice(0, 10),
      null,
      userData.leaveRequests
    );
    const availableVehicleCount = userData.vehicles.filter(
      (vehicle) => vehicle.status === 'available' && !activeVehicleIds.has(vehicle.id)
    ).length;
    const completedTickets = userData.tickets.filter((ticket) => ticket.status === 'completed').length;
    const requesterName = (ticket) => userData.profiles.find(
      (item) => item.id === (ticket.user_id || ticket.requester_id)
    )?.full_name || 'User';
    const normalizedAccountSearch = accountSearchQuery.trim().toLowerCase();
    const accountGroups = [
      { role: 'user', label: 'User accounts' },
      { role: 'driver', label: 'Driver accounts' },
      { role: 'admin', label: 'Admin accounts' },
      { role: 'guard', label: 'Guard accounts' }
    ]
      .filter((group) => accountRoleFilter === 'all' || accountRoleFilter === group.role)
      .map((group) => ({
        ...group,
        accounts: accountsForDisplay
          .filter((item) => String(item.role || '').toLowerCase() === group.role)
          .filter((item) => !normalizedAccountSearch || [
            item.username,
            item.full_name,
            item.first_name,
            item.last_name,
            item.department,
            item.phone_number
          ].some((value) => String(value || '').toLowerCase().includes(normalizedAccountSearch)))
      }))
      .filter((group) => !normalizedAccountSearch || group.accounts.length > 0);
    const filteredAccountCount = accountGroups.reduce((total, group) => total + group.accounts.length, 0);
    const filteredRegistrationRequests = registrationRequests.filter((request) => (
      !['account_created', 'rejected'].includes(String(request.status || '').toLowerCase())
      && (accountRoleFilter === 'all' || accountRoleFilter === request.requested_role)
      && (!normalizedAccountSearch || [
        request.employee_id,
        request.full_name,
        request.requested_role,
        request.phone_number,
        request.department,
        request.status
      ].some((value) => String(value || '').toLowerCase().includes(normalizedAccountSearch)))
    ));
    const activeTripStatuses = new Set(['outbound', 'at_destination', 'returning']);
    const activeTripSchedules = userData.schedules.filter((trip) => activeTripStatuses.has(trip.status));
    const managedVehicles = userData.vehicles.filter((vehicle) => (
      ['available', 'under_maintenance'].includes(vehicle.status)
      && !activeVehicleIds.has(vehicle.id)
    ));
    const scheduledTrips = userData.schedules.filter((trip) => trip.status === 'scheduled');
    const approvedTicketHistory = userData.tickets
      .filter((ticket) => ['approved', 'confirmed', 'completed'].includes(
        String(ticket.status || '').toLowerCase()
      ))
      .sort((left, right) => (
        new Date(right.reviewed_at || right.updated_at || right.travel_date || right.created_at || 0)
        - new Date(left.reviewed_at || left.updated_at || left.travel_date || left.created_at || 0)
      ));
    const getApprovedTicketSchedule = (ticket) => userData.schedules.find(
      (trip) => trip.ticket_id === ticket.id
    );
    const getApprovedTicketDateKey = (ticket) => {
      const linkedSchedule = getApprovedTicketSchedule(ticket);
      const date = ticket.travel_date
        || linkedSchedule?.scheduled_date
        || linkedSchedule?.departure_at
        || ticket.created_at;
      return String(date || '').slice(0, 10);
    };
    const normalizedApprovedTicketHistorySearch = approvedTicketHistorySearch.trim().toLowerCase();
    const matchesApprovedTicketHistorySearch = (ticket) => {
      if (!normalizedApprovedTicketHistorySearch) return true;
      const requesterId = ticket.user_id || ticket.requester_id;
      const requesterProfile = userData.profiles.find(
        (profile) => String(profile.id) === String(requesterId)
      );
      const requesterAccount = accountsForDisplay.find((account) => (
        String(account.auth_user_id || '') === String(requesterId)
        || String(account.id || '') === String(requesterId)
      ));
      return [
        requesterProfile?.full_name,
        requesterProfile?.username,
        requesterAccount?.full_name,
        requesterAccount?.username
      ].some((value) => String(value || '').toLowerCase().includes(
        normalizedApprovedTicketHistorySearch
      )) || matchesTicketReferenceSearch(normalizedApprovedTicketHistorySearch, ticket);
    };
    const approvedTicketHistoryDateRangeInvalid = Boolean(
      approvedTicketHistoryFrom
      && approvedTicketHistoryTo
      && approvedTicketHistoryFrom > approvedTicketHistoryTo
    );
    const filteredApprovedTicketHistory = approvedTicketHistoryDateRangeInvalid
      ? []
      : approvedTicketHistory.filter((ticket) => {
        const dateKey = getApprovedTicketDateKey(ticket);
        if ((approvedTicketHistoryFrom || approvedTicketHistoryTo) && !dateKey) return false;
        return (!approvedTicketHistoryFrom || dateKey >= approvedTicketHistoryFrom)
          && (!approvedTicketHistoryTo || dateKey <= approvedTicketHistoryTo)
          && matchesApprovedTicketHistorySearch(ticket);
      });
    const approvedTicketHistoryRangeLabel = approvedTicketHistoryFrom || approvedTicketHistoryTo
      ? `${approvedTicketHistoryFrom ? formatDate(approvedTicketHistoryFrom) : 'Any date'} – ${approvedTicketHistoryTo ? formatDate(approvedTicketHistoryTo) : 'Any date'}`
      : 'All travel dates';
    const approvedTicketHistoryFileDate = [
      approvedTicketHistoryFrom ? `from-${approvedTicketHistoryFrom}` : '',
      approvedTicketHistoryTo ? `to-${approvedTicketHistoryTo}` : ''
    ].filter(Boolean).join('_') || 'all-dates';
    const calendarYear = approvedTicketHistoryCalendarMonth.getFullYear();
    const calendarMonth = approvedTicketHistoryCalendarMonth.getMonth();
    const calendarFirstDay = new Date(calendarYear, calendarMonth, 1);
    const calendarStartOffset = calendarFirstDay.getDay();
    const approvedTicketHistoryCalendarDays = Array.from({ length: 42 }, (_, index) => {
      const date = new Date(calendarYear, calendarMonth, 1 - calendarStartOffset + index);
      return {
        date,
        key: localDateToDateKey(date),
        isCurrentMonth: date.getMonth() === calendarMonth
      };
    });
    const approvedTicketHistoryCalendarTitle = new Intl.DateTimeFormat('en', {
      month: 'long',
      year: 'numeric'
    }).format(approvedTicketHistoryCalendarMonth);
    const approvedTicketHistoryCalendarRangeLabel = approvedTicketHistoryFrom
      ? `${formatDate(approvedTicketHistoryFrom)} – ${approvedTicketHistoryTo ? formatDate(approvedTicketHistoryTo) : 'Select end date'}`
      : 'Select travel date range';
    const openApprovedTicketHistoryDatePicker = () => {
      const initialDate = approvedTicketHistoryFrom
        ? dateKeyToLocalDate(approvedTicketHistoryFrom)
        : new Date();
      setApprovedTicketHistoryCalendarMonth(new Date(
        initialDate.getFullYear(),
        initialDate.getMonth(),
        1
      ));
      setIsApprovedTicketHistoryDatePickerOpen(true);
    };
    const selectApprovedTicketHistoryCalendarDate = (dateKey) => {
      const selectedDate = dateKeyToLocalDate(dateKey);
      setApprovedTicketHistoryCalendarMonth(new Date(
        selectedDate.getFullYear(),
        selectedDate.getMonth(),
        1
      ));

      if (!approvedTicketHistoryFrom || approvedTicketHistoryTo || dateKey < approvedTicketHistoryFrom) {
        setApprovedTicketHistoryFrom(dateKey);
        setApprovedTicketHistoryTo('');
        return;
      }

      setApprovedTicketHistoryTo(dateKey);
      setIsApprovedTicketHistoryDatePickerOpen(false);
    };
    const handleDownloadApprovedTicketHistory = () => {
      if (approvedTicketHistoryDateRangeInvalid || !filteredApprovedTicketHistory.length) return;

      const rows = [
        ['Ticket number', 'Requester', 'Origin', 'Destination', 'Travel date', 'Departure time', 'Driver', 'Vehicle', 'Passengers', 'Purpose', 'Status', 'Approved by', 'Approved at'],
        ...filteredApprovedTicketHistory.map((ticket) => {
          const linkedSchedule = getApprovedTicketSchedule(ticket);
          const driverId = linkedSchedule?.driver_id || ticket.driver_id;
          const approverId = ticket.reviewed_by || linkedSchedule?.approved_by;
          const driverProfile = userData.profiles.find((profile) => profile.id === driverId);
          const approverProfile = userData.profiles.find((profile) => profile.id === approverId);
          return [
            ticket.ticket_code || ticket.ticket_number || ticket.id,
            requesterName(ticket),
            ticket.origin || linkedSchedule?.origin || '',
            ticket.destination || linkedSchedule?.destination || '',
            getApprovedTicketDateKey(ticket),
            formatTicketDepartureTime(linkedSchedule || ticket)
              || (linkedSchedule?.departure_at ? formatTime(linkedSchedule.departure_at) : ''),
            linkedSchedule?.driver_name || ticket.driver_name || driverProfile?.full_name || '',
            [linkedSchedule?.vehicle_plate_number || ticket.vehicle_plate_number, linkedSchedule?.vehicle_model || ticket.vehicle_model]
              .filter(Boolean)
              .join(' · '),
            ticket.passenger_count ?? '',
            ticket.purpose || linkedSchedule?.purpose || '',
            ticket.status === 'completed' ? 'Completed' : 'Approved',
            approverProfile?.full_name || '',
            ticket.reviewed_at || ''
          ];
        })
      ];
      const csv = rows.map((row) => row.map(escapeCsvCell).join(',')).join('\r\n');
      const blob = new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8' });
      const downloadUrl = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = downloadUrl;
      link.download = `approved-ticket-history_${approvedTicketHistoryFileDate}.csv`;
      document.body.append(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(downloadUrl), 1000);
    };
    const handlePrintApprovedTicketHistory = () => {
      if (approvedTicketHistoryDateRangeInvalid || !filteredApprovedTicketHistory.length) return;
      const previousTitle = document.title;
      document.title = `approved-ticket-history_${approvedTicketHistoryFileDate}`;
      try {
        window.print();
      } finally {
        document.title = previousTitle;
      }
    };
    const approvedRequestCount = userData.tickets.filter(
      (ticket) => ['approved', 'confirmed', 'completed'].includes(ticket.status)
    ).length;
    const today = new Date();
    const todayKey = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
    const todaySchedules = userData.schedules.filter(
      (trip) => getScheduleDateKey(trip) === todayKey
    );
    const scheduleExportTrips = userData.schedules.filter(
      (trip) => getScheduleDateKey(trip) === scheduleExportDate
    );
    const scheduleCalendarDate = new Date(`${scheduleExportDate || todayKey}T12:00:00`);
    const scheduleCalendarMonth = Number.isNaN(scheduleCalendarDate.getTime()) ? new Date() : scheduleCalendarDate;
    const scheduleCalendarYear = scheduleCalendarMonth.getFullYear();
    const scheduleCalendarMonthIndex = scheduleCalendarMonth.getMonth();
    const scheduleCalendarMonthLabel = new Intl.DateTimeFormat('en-PH', {
      month: 'long',
      year: 'numeric'
    }).format(scheduleCalendarMonth);
    const scheduleCalendarFirstDay = new Date(scheduleCalendarYear, scheduleCalendarMonthIndex, 1);
    const scheduleCalendarStart = new Date(scheduleCalendarYear, scheduleCalendarMonthIndex, 1 - scheduleCalendarFirstDay.getDay());
    const scheduleCalendarDays = Array.from({ length: 42 }, (_, index) => {
      const date = new Date(scheduleCalendarStart);
      date.setDate(scheduleCalendarStart.getDate() + index);
      const key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
      return { date, key };
    });
    const scheduleVehicleOptions = [...new Map(
      userData.schedules
        .filter((trip) => trip.vehicle_id || trip.vehicle_plate_number)
        .map((trip) => [trip.vehicle_id || trip.vehicle_plate_number, {
          id: trip.vehicle_id || trip.vehicle_plate_number,
          label: trip.vehicle_plate_number || trip.vehicle_model || 'Vehicle'
        }])
    ).values()];
    const scheduleDriverOptions = [...new Map(
      userData.schedules
        .filter((trip) => trip.driver_id || trip.driver_name)
        .map((trip) => [trip.driver_id || trip.driver_name, {
          id: trip.driver_id || trip.driver_name,
          label: trip.driver_name || 'Driver'
        }])
    ).values()];
    const matchesScheduleStatusFilter = (trip) => {
      if (['outbound', 'at_destination', 'returning'].includes(trip.status)) return scheduleStatusFilters.on_going;
      if (trip.status === 'scheduled') return scheduleStatusFilters.scheduled;
      if (trip.status === 'completed') return scheduleStatusFilters.completed;
      if (trip.status === 'cancelled') return scheduleStatusFilters.cancelled;
      return true;
    };
    const scheduleFilteredTrips = userData.schedules.filter((trip) => (
      matchesScheduleStatusFilter(trip)
      && (scheduleVehicleFilter === 'all'
        || (trip.vehicle_id || trip.vehicle_plate_number) === scheduleVehicleFilter)
      && (scheduleDriverFilter === 'all'
        || (trip.driver_id || trip.driver_name) === scheduleDriverFilter)
    ));
    const recentTickets = [...userData.tickets]
      .sort((left, right) => new Date(right.created_at || 0) - new Date(left.created_at || 0))
      .slice(0, 4);
    const activeVehicleRows = userData.vehicles
      .filter((vehicle) => activeVehicleIds.has(vehicle.id) || vehicle.status === 'on_trip')
      .slice(0, 4);
    const recentActivity = [...userData.schedules]
      .sort((left, right) => (
        new Date(right.updated_at || right.departure_at || 0)
        - new Date(left.updated_at || left.departure_at || 0)
      ))
      .slice(0, 4);
    const movingVehicleCount = userData.vehicles.filter(
      (vehicle) => vehicle.status === 'on_trip' || activeVehicleIds.has(vehicle.id)
    ).length;
    const idleVehicleCount = userData.vehicles.filter(
      (vehicle) => !activeVehicleIds.has(vehicle.id) && ['available', 'scheduled'].includes(vehicle.status)
    ).length;
    const maintenanceVehicleCount = userData.vehicles.filter(
      (vehicle) => !activeVehicleIds.has(vehicle.id) && vehicle.status === 'under_maintenance'
    ).length;
    const otherVehicleCount = Math.max(
      0,
      userData.vehicles.length - movingVehicleCount - idleVehicleCount - maintenanceVehicleCount
    );
    const fleetAvailability = userData.vehicles.length
      ? `${Math.round((availableVehicleCount / userData.vehicles.length) * 100)}%`
      : '—';
    const unreadAdminNotificationCount = userData.notifications.filter((item) => !item.is_read).length;
    const unreadAdminSettingsCount = Math.max(
      0,
      unreadAdminNotificationCount - Number(adminNavSeenCounts.settings || 0)
    );
    const pendingLeaveRequests = userData.leaveRequests
      .filter((request) => request.status === 'pending')
      .sort((left, right) => new Date(right.created_at || 0) - new Date(left.created_at || 0));
    const leaveRequestHistory = userData.leaveRequests
      .filter((request) => request.status !== 'pending')
      .sort((left, right) => new Date(right.reviewed_at || right.created_at || 0) - new Date(left.reviewed_at || left.created_at || 0));
    const renderLeaveRequestList = (requests, showReviewDetails = false) => (
      requests.length ? (
        <div className="admin-leave-request-list">
          {requests.map((request) => {
            const requester = userData.profiles.find((profile) => profile.id === request.user_id);
            const reviewer = showReviewDetails
              ? userData.profiles.find((profile) => profile.id === request.reviewed_by)
              : null;
            const affectedScheduledTrips = showReviewDetails
              ? []
              : userData.schedules
                .filter((trip) => {
                  const tripDate = getScheduleDateKey(trip);
                  return (
                    trip.driver_id === request.user_id
                    && trip.status === 'scheduled'
                    && tripDate >= request.start_date
                    && tripDate <= request.end_date
                  );
                })
                .sort((left, right) => (
                  new Date(left.departure_at || left.scheduled_date || 0)
                  - new Date(right.departure_at || right.scheduled_date || 0)
                ));
            return (
              <article className="admin-leave-request" key={request.id}>
                <div className="admin-leave-request-heading">
                  <div>
                    <strong>{requester?.full_name || 'Driver'}</strong>
                    <small>
                      {formatDate(`${request.start_date}T12:00:00`)}
                      {request.end_date !== request.start_date
                        ? ` – ${formatDate(`${request.end_date}T12:00:00`)}`
                        : ''}
                    </small>
                  </div>
                  <span className={`admin-status-tag status-${request.status}`}>
                    {request.status.replaceAll('_', ' ')}
                  </span>
                </div>
                <p>{request.reason}</p>
                {request.attachment_url && (
                  <a
                    className="admin-leave-evidence-link"
                    href={request.attachment_url}
                    target="_blank"
                    rel="noreferrer"
                  >
                    <img src={request.attachment_url} alt="Supporting image provided with the leave request" />
                    <span>View supporting image</span>
                  </a>
                )}
                {affectedScheduledTrips.length > 0 && (
                  <div className="admin-leave-trip-conflicts">
                    <strong>Scheduled trips during this leave</strong>
                    <div className="admin-leave-trip-conflict-list">
                      {affectedScheduledTrips.map((trip) => (
                        <div className="admin-leave-trip-conflict" key={trip.id}>
                          <span>
                            {getRoute(trip)} · {formatDate(`${getScheduleDateKey(trip)}T12:00:00`)}
                            {trip.departure_at ? ` at ${formatTime(trip.departure_at)}` : ''}
                          </span>
                          <button
                            type="button"
                            className="secondary-btn"
                            onClick={() => handleOpenScheduleEdit(trip)}
                          >
                            Reassign driver
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
                <small className="admin-leave-submitted">
                  Submitted {formatDate(request.created_at)}
                </small>
                {showReviewDetails ? (
                  <small className="admin-leave-review-detail">
                    Reviewed by {reviewer?.full_name || 'Admin'} · {formatDate(request.reviewed_at)}
                  </small>
                ) : (
                  <div className="admin-leave-actions">
                    <button
                      type="button"
                      className="secondary-btn"
                      onClick={() => handleReviewLeaveRequest(request, 'rejected')}
                      disabled={leaveReviewBusyId === request.id}
                    >
                      Decline
                    </button>
                    <button
                      type="button"
                      className="primary-btn"
                      onClick={() => handleReviewLeaveRequest(request, 'approved')}
                      disabled={leaveReviewBusyId === request.id}
                    >
                      {leaveReviewBusyId === request.id ? 'Saving…' : 'Approve'}
                    </button>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      ) : (
        <p className="empty-state">
          {showReviewDetails ? 'No reviewed leave requests yet.' : 'There are no pending leave requests.'}
        </p>
      )
    );
    const adminNavigationItems = [
      { id: 'overview', label: 'Dashboard', icon: Monitor },
      { id: 'schedules', label: 'Trip Management', icon: ClipboardList, count: scheduledTrips.length + pendingTickets.length, countLabel: 'scheduled trips and pending requests' },
      { id: 'live-monitor', label: 'Live Tracking', icon: MapPin, count: liveTripCount, countLabel: 'active trips' },
      { id: 'vehicles', label: 'Vehicle Management', icon: CarFront, count: userData.vehicles.length, countLabel: 'vehicles' },
      { id: 'accounts', label: 'Accounts', icon: UsersRound, count: accountsForDisplay.length, countLabel: 'accounts' },
      { id: 'leave-requests', label: 'Personal Leave', icon: CalendarDays, count: pendingLeaveRequests.length, countLabel: 'pending personal leave requests' },
      { id: 'reports', label: 'Reports', icon: ChartNoAxesColumnIncreasing, count: completedTickets, countLabel: 'completed trips' }
    ];
    const activeAdminPage = adminNavigationItems.find((item) => item.id === activeAdminNav);
    const unreadNotificationCount = userData.notifications.filter((item) => !item.is_read).length;

    return (
      <>
        <div className={`admin-workspace${isMobileNavigationOpen ? ' is-mobile-nav-open' : ''}`}>
          <aside className="admin-sidebar">
            <button
              type="button"
              className="mobile-nav-close"
              aria-label="Close navigation menu"
              onClick={() => setIsMobileNavigationOpen(false)}
            >
              <X size={20} aria-hidden="true" />
            </button>
            <a
              className="admin-sidebar-brand"
              href="#overview"
              aria-label="PTV Operations Control Center"
              onClick={(event) => handleAdminPageLink(event, 'overview', 0)}
            >
              <img src={ptvLogo} alt="PTV Philippines Television" />
            </a>
            <nav className="admin-sidebar-nav" id="admin-sidebar-navigation" aria-label="Admin navigation">
              {adminNavigationItems.map(({ id, label, icon: Icon, count, countLabel }) => {
                const unreadCount = Math.max(0, Number(count || 0) - Number(adminNavSeenCounts[id] || 0));
                return (
                  <a
                    key={id}
                    className={activeAdminNav === id ? 'active' : ''}
                    href={`#${id}`}
                    aria-current={activeAdminNav === id ? 'page' : undefined}
                    onClick={(event) => {
                      handleAdminPageLink(event, id, count);
                      if (id === 'schedules') {
                        handleMarkAdminTicketRequestsSeen(unseenPendingTickets.map((ticket) => ticket.id));
                      }
                    }}
                    title={label}
                  >
                    <Icon size={18} aria-hidden="true" />
                    <span>{label}</span>
                    {unreadCount > 0 && (
                      <span
                        className="admin-sidebar-badge"
                        aria-label={`${unreadCount} ${countLabel}`}
                        title={`${unreadCount} ${countLabel}`}
                      >
                        {unreadCount > 99 ? '99+' : unreadCount}
                      </span>
                    )}
                  </a>
                );
              })}
              <button
                type="button"
                onClick={() => {
                  setIsMobileNavigationOpen(false);
                  handleOpenAdminSection('settings', unreadAdminNotificationCount);
                  handleOpenAdminProfile();
                }}
              >
                <Settings size={18} aria-hidden="true" />
                <span>Settings</span>
                {unreadAdminSettingsCount > 0 && (
                  <span
                    className="admin-sidebar-badge"
                    aria-label={`${unreadAdminSettingsCount} unread notifications`}
                    title={`${unreadAdminSettingsCount} unread notifications`}
                  >
                    {unreadAdminSettingsCount > 99 ? '99+' : unreadAdminSettingsCount}
                  </span>
                )}
              </button>
            </nav>
            <div className="admin-sidebar-footer">
              <strong>Travel Smart.</strong>
              <em>Be Informed.</em>
              <span className="ptv-color-stripe" aria-hidden="true"><i /><i /><i /></span>
            </div>
          </aside>
          {isMobileNavigationOpen && (
            <button
              type="button"
              className="mobile-nav-backdrop"
              aria-label="Close navigation menu"
              onClick={() => setIsMobileNavigationOpen(false)}
            />
          )}

          <div className="admin-main-column">
            <header className="admin-topbar">
              <MobileNavToggle
                isOpen={isMobileNavigationOpen}
                onClick={() => setIsMobileNavigationOpen((open) => !open)}
                controls="admin-sidebar-navigation"
                className="admin-mobile-nav-toggle"
              />
              <div className="admin-topbar-actions">
                <LiveClock compact />
                <button
                  type="button"
                  className="admin-theme-toggle"
                  aria-label={isAdminDarkMode ? 'Switch to light mode' : 'Switch to dark mode'}
                  aria-pressed={isAdminDarkMode}
                  title={isAdminDarkMode ? 'Switch to light mode' : 'Switch to dark mode'}
                  onClick={() => setIsAdminDarkMode((enabled) => !enabled)}
                >
                  {isAdminDarkMode
                    ? <Sun size={17} aria-hidden="true" />
                    : <Moon size={17} aria-hidden="true" />}
                  <span key={isAdminDarkMode ? 'light-mode' : 'dark-mode'}>
                    {isAdminDarkMode ? 'Light mode' : 'Dark mode'}
                  </span>
                </button>
                <span className={`admin-system-status${userData.error ? ' is-error' : ''}`} title={dbStatus}>
                  <i aria-hidden="true" />
                  {userData.error ? 'Connection issue' : 'System online'}
                </span>
                <div className="admin-notification-menu" ref={adminNotificationMenuRef}>
                  <button
                    type="button"
                    className="admin-notification-button"
                    aria-label={`View notifications; ${unreadNotificationCount} unread`}
                    aria-expanded={isAdminNotificationsOpen}
                    aria-controls="admin-notification-popover"
                    onClick={(event) => {
                      if (!isAdminNotificationsOpen) adminNotificationTriggerRef.current = event.currentTarget;
                      setIsAdminNotificationsOpen((open) => !open);
                    }}
                  >
                    <Bell size={18} aria-hidden="true" />
                    {unreadNotificationCount > 0 && (
                      <span className="admin-notification-count" aria-hidden="true">
                        {unreadNotificationCount > 9 ? '9+' : unreadNotificationCount}
                      </span>
                    )}
                  </button>
                </div>
                <button
                  type="button"
                  className="admin-profile-button"
                  aria-label={`Account: ${userData.profile?.full_name || 'Admin'}`}
                  onClick={handleOpenAdminProfile}
                >
                  <span className="admin-profile-avatar">
                    {(userData.profile?.full_name || 'Admin').split(/\s+/).map((part) => part[0]).join('').slice(0, 2).toUpperCase()}
                  </span>
                  <span>
                    <strong>{userData.profile?.full_name || 'Admin'}</strong>
                    <small>{userData.profile?.department || 'System Administrator'}</small>
                  </span>
                  <span aria-hidden="true"><ChevronDown size={14} /></span>
                </button>
                <button type="button" className="admin-signout-button" onClick={handleSignOut}>Sign out</button>
                {isAdminNotificationsOpen && (
                  <section
                    className="admin-notification-popover"
                    id="admin-notification-popover"
                    ref={adminNotificationPopoverRef}
                    role="region"
                    aria-label="Notifications"
                  >
                    <header className="admin-notification-popover-heading">
                      <div>
                        <h2>Notifications</h2>
                        <span>{unreadNotificationCount ? `${unreadNotificationCount} unread` : 'You’re all caught up'}</span>
                      </div>
                      <div>
                        <button
                          type="button"
                          onClick={handleMarkRemindersRead}
                          disabled={!unreadNotificationCount || userData.loading}
                        >
                          Mark read
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setIsAdminNotificationsOpen(false);
                            adminNotificationTriggerRef.current?.focus();
                          }}
                        >
                          Close
                        </button>
                      </div>
                    </header>
                    {notificationError && <p className="admin-notification-error" role="alert">{notificationError}</p>}
                    {userData.loading ? (
                      <p className="admin-notification-empty">Loading notifications…</p>
                    ) : userData.notifications.length ? (
                      <ul className="admin-notification-list">
                        {userData.notifications.slice(0, 5).map((item) => (
                          <li key={item.id} className={item.is_read ? 'is-read' : ''}>
                            <span className="admin-notification-dot" aria-hidden="true" />
                            <span>
                              <strong>{getField(item, ['title', 'subject']) || 'Notification'}</strong>
                              <small>{getField(item, ['message', 'body', 'description']) || 'No message provided.'}</small>
                            </span>
                            <time>{formatTime(item.created_at)}</time>
                          </li>
                        ))}
                      </ul>
                    ) : <p className="admin-notification-empty">No notifications yet.</p>}
                  </section>
                )}
              </div>
            </header>

            <main
              className="dashboard admin-dashboard"
              id="overview"
              data-active-page={activeAdminNav}
              onClick={(event) => {
                const anchor = event.target instanceof Element
                  ? event.target.closest('a[href^="#"]')
                  : null;
                const targetId = anchor?.getAttribute('href')?.slice(1);
                const pageByTarget = {
                  approvals: 'schedules',
                  'live-alerts': 'live-monitor',
                  'vehicle-status': 'vehicles'
                };
                const targetPage = pageByTarget[targetId] || targetId;
                const targetNavigationItem = adminNavigationItems.find((item) => item.id === targetPage);
                if (targetNavigationItem) {
                  handleAdminPageLink(event, targetPage, targetNavigationItem.count, targetId);
                }
              }}
            >
              {activeAdminNav !== 'overview' && activeAdminPage && (
                <header className="admin-inner-page-heading">
                  <span>OPERATIONS CONTROL CENTER</span>
                  <h1>{activeAdminPage.label}</h1>
                  <p>Manage PTV operations from your dashboard.</p>
                </header>
              )}
              <div className="admin-overview-content">
              <section
                className="admin-hero-banner"
                style={{
                  backgroundImage: `linear-gradient(90deg, ${isAdminDarkMode
                    ? 'rgba(11, 18, 32, .98) 0%, rgba(11, 18, 32, .88) 45%, rgba(11, 18, 32, .2) 100%'
                    : 'rgba(247, 250, 255, .98) 0%, rgba(247, 250, 255, .88) 45%, rgba(247, 250, 255, .05) 100%'}), url("${backgroundPhoto}")`
                }}
              >
                <div className="admin-hero-copy">
                  <span className="admin-hero-eyebrow">ADMIN DASHBOARD</span>
                  <h1>Operations Control Center</h1>
                  <p>Monitor. Manage. Approve. Keep PTV on the move.</p>
                  <button
                    type="button"
                    className="admin-hero-review-leave"
                    onClick={() => navigateAdminPage('leave-requests', pendingLeaveRequests.length)}
                  >
                    <CalendarDays size={16} aria-hidden="true" />
                    <span>Review Personal Leave</span>
                    <span className="admin-hero-review-leave-count">
                      {pendingLeaveRequests.length} pending
                    </span>
                  </button>
                  <span className="ptv-color-stripe" aria-hidden="true"><i /><i /><i /></span>
                </div>
                <div className="admin-hero-motto">
                  <strong>A Stronger Philippines</strong>
                  <span>Through Information</span>
                </div>
              </section>

              <section className="admin-kpi-grid" aria-label="Operations overview">
                {[
                  { label: 'Pending Trips', value: scheduledTrips.length, detail: 'Approved, awaiting departure', icon: FileText, tone: 'blue' },
                  { label: 'Active Vehicles', value: activeVehicleIds.size, detail: 'Currently deployed', icon: CarFront, tone: 'green' },
                  { label: 'Approved Requests', value: approvedRequestCount, detail: 'Approved, confirmed or completed', icon: Check, tone: 'yellow' },
                  { label: 'Pending Approvals', value: pendingTickets.length, detail: 'Awaiting action', icon: Clock3, tone: 'red' },
                  { label: 'Driver Accounts', value: userData.drivers.length, detail: 'Registered drivers', icon: UsersRound, tone: 'purple' },
                  { label: 'Fleet Availability', value: fleetAvailability, detail: `${availableVehicleCount} of ${userData.vehicles.length} vehicles available`, icon: ChartNoAxesColumnIncreasing, tone: 'cyan' }
                ].map(({ label, value, detail, icon: Icon, tone }) => (
                  <article className={`admin-kpi-card tone-${tone}`} key={label}>
                    <span className="admin-kpi-icon"><Icon size={19} aria-hidden="true" /></span>
                    <span className="admin-kpi-value">{value}</span>
                    <strong>{label}</strong>
                    <small>{detail}</small>
                  </article>
                ))}
              </section>

              <section className="admin-operations-grid">
                <section
                  ref={adminMapPanelRef}
                  className={`panel-block admin-overview-panel admin-map-panel${isAdminMapExpanded ? ' is-wide' : ''}`}
                  id="live-monitor"
                >
                  <div className="admin-widget-heading">
                    <div className="admin-widget-title">
                      <MapPinned size={18} aria-hidden="true" />
                      <div>
                        <h2>Real-Time Fleet Tracking</h2>
                        <p>Live location of PTV vehicles across the Philippines</p>
                      </div>
                    </div>
                    <div className="admin-map-heading-actions">
                      <a
                        className={`admin-map-request-alert${unseenPendingTickets.length ? '' : ' is-idle'}`}
                        href="#schedules"
                        aria-label={unseenPendingTickets.length
                          ? `${unseenPendingTickets.length} new trip ticket ${unseenPendingTickets.length === 1 ? 'request' : 'requests'}`
                          : 'No new trip ticket requests'}
                        aria-live="polite"
                        onClick={handleReviewPendingTickets}
                      >
                        <Bell size={14} aria-hidden="true" />
                        <span>
                          {unseenPendingTickets.length
                            ? `${unseenPendingTickets.length} new trip ticket ${unseenPendingTickets.length === 1 ? 'request' : 'requests'}`
                            : 'No new trip requests'}
                        </span>
                      </a>
                      <span className="admin-live-count">{liveTripCount} active</span>
                      <button
                        type="button"
                        className="admin-map-expand-button"
                        aria-label={isAdminMapExpanded ? 'Exit wide map view' : 'Expand map to wide view'}
                        aria-expanded={isAdminMapExpanded}
                        onClick={() => updateAdminMapExpanded(!isAdminMapExpanded)}
                      >
                        {isAdminMapExpanded ? <Minimize2 size={16} aria-hidden="true" /> : <Maximize2 size={16} aria-hidden="true" />}
                        <span>{isAdminMapExpanded ? 'Exit wide view' : 'View wide'}</span>
                      </button>
                    </div>
                  </div>
                  {userData.loading ? (
                    <p className="empty-state">Loading active trips…</p>
                  ) : (
                    <Suspense fallback={<p className="booking-map-placeholder">Loading live trip map…</p>}>
                      <LiveTripsMap
                        key={`admin-live-map-${liveMaintenanceUpdateKey}`}
                        schedules={userData.schedules}
                        locations={userData.locations}
                        profiles={userData.profiles}
                        vehicles={userData.vehicles}
                        showCompletedTripClear
                      />
                    </Suspense>
                  )}
                </section>

                <div className="admin-operations-side">
                  <section className="panel-block admin-overview-panel admin-alerts-panel" id="live-alerts">
                    <div className="admin-widget-heading">
                      <div className="admin-widget-title">
                        <Bell size={18} aria-hidden="true" />
                        <div>
                          <h2>Live Alerts</h2>
                          <p>Current driver trip statuses</p>
                        </div>
                      </div>
                      <a href="#schedules">View all</a>
                    </div>
                    <div className="admin-alert-list">
                      {activeTripSchedules.length ? activeTripSchedules.slice(0, 3).map((trip) => {
                        const location = userData.locations.find((item) => item.trip_schedule_id === trip.id);
                        return (
                          <article className={`admin-alert-item ${trip.status === 'at_destination' ? 'is-arrived' : ''}`} key={trip.id}>
                            <span className="admin-alert-dot" aria-hidden="true" />
                            <div>
                              <strong>{trip.vehicle_plate_number || 'Vehicle'} · {getTripStatusLabel(trip.status)}</strong>
                              <small>{trip.driver_name || 'Driver'} · {location ? `GPS ${formatDate(location.recorded_at)}` : 'Waiting for GPS update'}</small>
                            </div>
                          </article>
                        );
                      }) : (
                        <p className="admin-widget-empty">No active trips right now.</p>
                      )}
                    </div>
                  </section>

                  <section className="panel-block admin-overview-panel admin-fleet-panel" id="vehicle-status">
                    <div className="admin-widget-heading">
                      <div className="admin-widget-title">
                        <CarFront size={18} aria-hidden="true" />
                        <div>
                          <h2>Vehicle Status</h2>
                          <p>Fleet readiness at a glance</p>
                        </div>
                      </div>
                      <a href="#vehicles">View details</a>
                    </div>
                    <div className="admin-fleet-summary">
                      <div
                        className="admin-fleet-donut"
                        style={{
                          background: userData.vehicles.length
                            ? `conic-gradient(#09b981 0 ${movingVehicleCount / userData.vehicles.length * 100}%, #f6b500 ${movingVehicleCount / userData.vehicles.length * 100}% ${(movingVehicleCount + idleVehicleCount) / userData.vehicles.length * 100}%, #ef4444 ${(movingVehicleCount + idleVehicleCount) / userData.vehicles.length * 100}% ${(movingVehicleCount + idleVehicleCount + maintenanceVehicleCount) / userData.vehicles.length * 100}%, #cbd5e1 ${(movingVehicleCount + idleVehicleCount + maintenanceVehicleCount) / userData.vehicles.length * 100}% 100%)`
                            : '#e5eaf2'
                        }}
                        role="img"
                        aria-label={`${userData.vehicles.length} total vehicles: ${movingVehicleCount} moving, ${idleVehicleCount} idle, ${maintenanceVehicleCount} in maintenance, ${otherVehicleCount} other`}
                      >
                        <span><strong>{userData.vehicles.length}</strong><small>Total Vehicles</small></span>
                      </div>
                      <ul className="admin-fleet-legend">
                        <li><i className="fleet-moving" /> <strong>{movingVehicleCount}</strong> Moving</li>
                        <li><i className="fleet-idle" /> <strong>{idleVehicleCount}</strong> Idle</li>
                        <li><i className="fleet-maintenance" /> <strong>{maintenanceVehicleCount}</strong> Maintenance</li>
                        {otherVehicleCount > 0 && <li><i className="fleet-other" /> <strong>{otherVehicleCount}</strong> Other</li>}
                      </ul>
                    </div>
                  </section>

                  <div className="admin-side-bottom-grid">
                    <section className="panel-block admin-overview-panel admin-mini-panel">
                      <div className="admin-widget-heading">
                        <div className="admin-widget-title">
                          <ClipboardList size={17} aria-hidden="true" />
                          <h2>Trip Requests</h2>
                        </div>
                        <a href="#approvals">View all</a>
                      </div>
                      <div className="admin-mini-list">
                        {recentTickets.length ? recentTickets.slice(0, 3).map((ticket) => (
                          <div className="admin-mini-request" key={ticket.id}>
                            <div>
                              <strong>{String(ticket.id).slice(0, 8).toUpperCase()}</strong>
                              <small>{getRoute(ticket)}</small>
                            </div>
                            <span className={`admin-status-tag status-${ticket.status}`}>{ticket.status.replaceAll('_', ' ')}</span>
                          </div>
                        )) : <p className="admin-widget-empty">No matching requests.</p>}
                      </div>
                    </section>

                    <section className="panel-block admin-overview-panel admin-mini-panel">
                      <div className="admin-widget-heading">
                        <div className="admin-widget-title">
                          <CalendarDays size={17} aria-hidden="true" />
                          <h2>Today's Schedules</h2>
                        </div>
                        <a href="#schedules">View all</a>
                      </div>
                      <div className="admin-today-total">
                        <strong>{todaySchedules.length}</strong>
                        <span>Scheduled trips today</span>
                      </div>
                      <div className="admin-today-breakdown">
                        <span><i className="fleet-moving" />{todaySchedules.filter((trip) => trip.status === 'completed').length} Completed</span>
                        <span><i className="fleet-idle" />{todaySchedules.filter((trip) => trip.status === 'scheduled').length} Upcoming</span>
                        <span><i className="fleet-other" />{todaySchedules.filter((trip) => activeTripStatuses.has(trip.status)).length} In progress</span>
                      </div>
                    </section>
                  </div>
                </div>
              </section>

              <section className="admin-data-grid" id="reports" aria-label="Recent operations">
                <article className="panel-block admin-overview-panel admin-data-panel">
                  <div className="admin-widget-heading">
                    <div className="admin-widget-title">
                      <FileText size={17} aria-hidden="true" />
                      <h2>Recent Trip Requests</h2>
                    </div>
                    <a href="#approvals">View all</a>
                  </div>
                  <div className="admin-data-list">
                    {recentTickets.length ? recentTickets.map((ticket) => (
                      <button
                        type="button"
                        className="admin-data-row admin-request-row"
                        key={ticket.id}
                        onClick={() => handleViewTicket(ticket)}
                      >
                        <span>{String(ticket.id).slice(0, 8).toUpperCase()}</span>
                        <strong>{getRoute(ticket)}</strong>
                        <small>{formatDate(ticket.created_at || ticket.travel_date)}</small>
                        <em className={`admin-status-tag status-${ticket.status}`}>{ticket.status.replaceAll('_', ' ')}</em>
                      </button>
                    )) : <p className="admin-widget-empty">No matching trip requests.</p>}
                  </div>
                </article>

                <article className="panel-block admin-overview-panel admin-data-panel">
                  <div className="admin-widget-heading">
                    <div className="admin-widget-title">
                      <CarFront size={17} aria-hidden="true" />
                      <h2>Active Vehicles</h2>
                    </div>
                    <a href="#vehicles">View all</a>
                  </div>
                  <div className="admin-data-list">
                    {activeVehicleRows.length ? activeVehicleRows.map((vehicle) => {
                      const trip = activeTripSchedules.find((item) => item.vehicle_id === vehicle.id);
                      return (
                        <div className="admin-data-row" key={vehicle.id}>
                          <strong>{vehicle.plate_number}</strong>
                          <span>{vehicle.model}</span>
                          <small>{trip ? getRoute(trip) : 'Trip in progress'}</small>
                          <em className="admin-status-tag status-active">Moving</em>
                        </div>
                      );
                    }) : <p className="admin-widget-empty">{normalizedDashboardSearch ? 'No matching active vehicles.' : 'No vehicles are on active trips.'}</p>}
                  </div>
                </article>

                <article className="panel-block admin-overview-panel admin-data-panel">
                  <div className="admin-widget-heading">
                    <div className="admin-widget-title">
                      <UsersRound size={17} aria-hidden="true" />
                      <h2>Recent Driver Activity</h2>
                    </div>
                    <a href="#schedules">View schedules</a>
                  </div>
                  <div className="admin-data-list">
                    {recentActivity.length ? recentActivity.map((trip) => (
                      <div className="admin-data-row admin-activity-row" key={trip.id}>
                        <strong>{trip.driver_name || 'Driver not assigned'}</strong>
                        <span>{trip.vehicle_plate_number || 'No vehicle'}</span>
                        <small>{getTripStatusLabel(trip.status)} · {formatDate(trip.updated_at || trip.departure_at)}</small>
                      </div>
                    )) : <p className="admin-widget-empty">{normalizedDashboardSearch ? 'No matching driver activity.' : 'No trip activity yet.'}</p>}
                  </div>
                </article>
              </section>

              <section className="admin-it-support-card panel-block" aria-labelledby="admin-it-support-title">
                <div className="admin-it-support-heading">
                  <div className="admin-it-support-title">
                    <span className="admin-it-support-icon">
                      <Wrench size={19} aria-hidden="true" />
                    </span>
                    <div>
                      <span className="admin-it-support-eyebrow">ADMIN SUPPORT</span>
                      <h2 id="admin-it-support-title">IT Team Contact</h2>
                      <p>Need help with the system? Contact any IT team member by phone or Facebook.</p>
                    </div>
                  </div>
                  <span className="admin-it-support-badge">6 team members</span>
                </div>
                <div className="admin-it-support-details">
                  {adminSupportContacts.map((contact) => (
                    <div className="admin-it-support-detail" key={contact.phone}>
                      <UserRound size={17} aria-hidden="true" />
                      <div>
                        <strong>{contact.name}</strong>
                        <a className="admin-it-support-contact-link" href={`tel:${contact.phone}`}>
                          <Phone size={14} aria-hidden="true" />
                          {contact.phone}
                        </a>
                        <a
                          className="admin-it-support-contact-link"
                          href={contact.facebook}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          <ExternalLink size={14} aria-hidden="true" />
                          Facebook profile
                        </a>
                      </div>
                    </div>
                  ))}
                </div>
              </section>
              </div>

          <section className="panel-block admin-leave-requests-page" aria-label="Personal leave requests">
            <div className="panel-heading">
              <div>
                <h2>Driver personal leave</h2>
                <p>Review leave dates and supporting images submitted by drivers.</p>
              </div>
              <div className="admin-leave-page-actions">
                <button
                  type="button"
                  className="admin-leave-history-trigger"
                  aria-expanded={isLeaveHistoryOpen}
                  aria-controls="admin-leave-history-content"
                  aria-label={isLeaveHistoryOpen
                    ? 'Hide leave history'
                    : `View leave history (${leaveRequestHistory.length} requests)`}
                  onClick={() => setIsLeaveHistoryOpen((open) => !open)}
                >
                  <Clock3 size={16} aria-hidden="true" />
                  History ({leaveRequestHistory.length})
                </button>
                <button type="button" onClick={() => setRefreshKey((key) => key + 1)}>
                  Refresh
                </button>
              </div>
            </div>
            {userData.leaveRequestsError && (
              <p className="form-message error-message" role="alert">{userData.leaveRequestsError}</p>
            )}
            {leaveReviewError && <p className="form-message error-message" role="alert">{leaveReviewError}</p>}
            {userData.loading ? (
              <p className="empty-state">Loading personal leave requests…</p>
            ) : (
              <>
                <section className="admin-leave-request-section" aria-label="Pending leave requests">
                  <div className="admin-leave-request-section-heading">
                    <h3>Pending requests</h3>
                    <span>{pendingLeaveRequests.length}</span>
                  </div>
                  {renderLeaveRequestList(pendingLeaveRequests)}
                </section>
                <section
                  id="admin-leave-history-content"
                  className="admin-leave-request-section admin-leave-history"
                  aria-label="Reviewed leave requests"
                  hidden={!isLeaveHistoryOpen}
                >
                  <div className="admin-leave-request-section-heading">
                    <div>
                      <h3>Leave history</h3>
                      <p>Approved and declined requests are kept here.</p>
                    </div>
                    <span>{leaveRequestHistory.length}</span>
                  </div>
                  <div className="admin-leave-history-content">
                    {renderLeaveRequestList(leaveRequestHistory, true)}
                  </div>
                </section>
              </>
            )}
          </section>

          {workflowError && <p className="form-message error-message" role="alert">{workflowError}</p>}

          <section className="content-grid admin-trip-management-grid">
            <div className="panel-block" id="approvals">
              <div className="panel-heading">
                <h3>Ticket approval queue</h3>
                <button type="button" onClick={() => setRefreshKey((key) => key + 1)}>Refresh</button>
              </div>
              {userData.loading ? (
                <p className="empty-state">Loading requests…</p>
              ) : pendingTickets.length ? (
                <div className="ticket-list">
                  {pendingTickets.map((ticket) => (
                    <article key={ticket.id} className="ticket-item admin-ticket">
                      <div>
                        <div className="ticket-topline">
                          <strong>{requesterName(ticket)}</strong>
                          <span className="ticket-status">{ticket.requester_role} · pending</span>
                        </div>
                        <p>{getRoute(ticket)}</p>
                        <small>
                          {formatDate(ticket.travel_date)}
                          {formatTicketDepartureTime(ticket) ? ` · ${formatTicketDepartureTime(ticket)}` : ''}
                          {` · ${ticket.passenger_count} passenger(s)`}
                          {ticket.purpose ? ` · ${ticket.purpose}` : ''}
                        </small>
                      </div>
                      <div className="modal-actions">
                        <button
                          type="button"
                          className="secondary-btn"
                          onClick={() => handleViewTicket(ticket)}
                        >
                          View details
                        </button>
                        <button
                          type="button"
                          className="primary-btn admin-btn"
                          onClick={() => handleOpenAssignment(ticket)}
                          disabled={
                            workflowBusy
                            || !userData.drivers.length
                            || !availableVehicles.length
                          }
                          title={!userData.drivers.length
                            ? 'Add a Driver account first.'
                            : !availableVehicles.length
                              ? 'Add an available vehicle first.'
                            : ''}
                        >
                          Approve and assign
                        </button>
                        <button
                          type="button"
                          className="secondary-btn"
                          onClick={() => handleOpenTicketRejection(ticket)}
                          disabled={workflowBusy}
                        >
                          Reject
                        </button>
                      </div>
                    </article>
                  ))}
                </div>
              ) : <p className="empty-state">There are no pending ticket requests.</p>}
            </div>

            <div className="panel-block" id="accounts">
              <div className="panel-heading">
                <h3>{activeAdminNav === 'drivers' ? 'Driver management' : 'Account management'}</h3>
                <button
                  type="button"
                  onClick={() => {
                    setAccountDraft({ ...emptyAccountDraft });
                    setAccountError('');
                    setAccountSuccess('');
                    setIsAccountModalOpen(true);
                  }}
                >
                  Add account
                </button>
              </div>
              {accountSuccess && <p className="form-message success-message" role="status">{accountSuccess}</p>}
              {accountListError && <p className="form-message error-message" role="alert">{accountListError}</p>}
              {accountRoleFilter !== 'admin' && (
                <div className="account-list">
                  <section className="account-group" aria-label="PTV ID registration requests">
                    <h4>
                      PTV ID registration requests
                      <span>{registrationRequests.filter((request) => request.status === 'pending').length} pending</span>
                    </h4>
                    {filteredRegistrationRequests.length ? filteredRegistrationRequests.map((request) => (
                      <div key={request.id} className="history-item account-item">
                        <div>
                          <strong>{request.full_name || 'Applicant awaiting ID review'}</strong>
                          <small>PTV ID · {request.employee_id || 'not verified yet'} · {request.requested_role}</small>
                          {request.phone_number && (
                            <small>{request.phone_number}{request.department ? ` · ${request.department}` : ''}</small>
                          )}
                          <small>Submitted {new Date(request.submitted_at).toLocaleDateString()}</small>
                          {request.id_image_url && (
                            <a
                              className="text-button registration-photo-link"
                              href={request.id_image_url}
                              target="_blank"
                              rel="noreferrer"
                            >
                              View submitted ID photo
                            </a>
                          )}
                        </div>
                        <span>{request.status === 'account_created' ? 'Account created' : request.status}</span>
                        {request.status === 'pending' && (
                          <div className="account-actions">
                            <button
                              type="button"
                              className="secondary-btn"
                              onClick={() => {
                                setRegistrationReviewError('');
                                setRegistrationReviewDraft({
                                  ...emptyRegistrationReviewDraft,
                                  role: request.requested_role || 'user'
                                });
                                setRegistrationReviewRequest(request);
                              }}
                              disabled={accountBusy}
                            >
                              Approve ID
                            </button>
                            <button
                              type="button"
                              className="text-button account-delete-button"
                              onClick={() => {
                                if (window.confirm('Reject this PTV ID registration request?')) {
                                  handleReviewRegistrationRequest(request, 'reject');
                                }
                              }}
                              disabled={accountBusy}
                            >
                              Reject
                            </button>
                          </div>
                        )}
                        {request.status === 'approved' && (
                          <div className="account-actions">
                            <button
                              type="button"
                              className="primary-btn admin-btn"
                              onClick={() => handleCreateAccountFromRegistration(request)}
                              disabled={accountBusy}
                            >
                              Create account
                            </button>
                          </div>
                        )}
                      </div>
                    )) : <p className="empty-state">No ID registration requests match this filter.</p>}
                  </section>
                </div>
              )}
              <div className="admin-account-controls">
                <label className="admin-account-search">
                  <Search size={16} aria-hidden="true" />
                  <input
                    type="search"
                    value={accountSearchQuery}
                    onChange={(event) => setAccountSearchQuery(event.target.value)}
                    placeholder="Search by name, phone, or department"
                    aria-label="Search accounts by name, phone number, or department"
                  />
                </label>
                <div className="admin-account-filters" role="group" aria-label="Filter accounts by role">
                  {[
                    { value: 'all', label: 'All accounts' },
                    { value: 'user', label: 'Users' },
                    { value: 'driver', label: 'Drivers' },
                    { value: 'admin', label: 'Admins' },
                    { value: 'guard', label: 'Guards' }
                  ].map((filter) => (
                    <button
                      type="button"
                      key={filter.value}
                      className={accountRoleFilter === filter.value ? 'active' : ''}
                      aria-pressed={accountRoleFilter === filter.value}
                      onClick={() => setAccountRoleFilter(filter.value)}
                    >
                      {filter.label}
                    </button>
                  ))}
                </div>
                <span className="admin-account-result-count" aria-live="polite">
                  {filteredAccountCount} {filteredAccountCount === 1 ? 'account' : 'accounts'}
                </span>
              </div>
              <div className="account-list">
                {accountGroups.length ? accountGroups.map((group) => (
                    <section
                      className="account-group"
                      id={group.role === 'driver' ? 'drivers' : undefined}
                      key={group.role}
                      aria-label={group.label}
                    >
                      <h4>{group.label}<span>{group.accounts.length}</span></h4>
                      {group.accounts.length ? group.accounts.map((item) => (
                        <div
                          key={item.id || item.username}
                          ref={String(highlightedAccountId) === String(item.id) ? highlightedAccountRowRef : null}
                          className={`history-item account-item${String(highlightedAccountId) === String(item.id) ? ' is-new-account' : ''}`}
                        >
                          <div>
                            <strong>{item.full_name || item.username}</strong>
                            {String(highlightedAccountId) === String(item.id) && (
                              <span className="account-new-badge">Just created</span>
                            )}
                            <small>{item.department ? `${item.role} · ${item.department}` : item.role}</small>
                            {item.phone_number && <small>{item.phone_number}</small>}
                            {item.employee_id && <small>PTV ID · {item.employee_id}</small>}
                          </div>
                          <span>{item.status}</span>
                          {group.role !== 'admin' && (
                            <div className="account-actions">
                              {item.can_manage && (
                                <button
                                  type="button"
                                  className="secondary-btn"
                                  onClick={() => {
                                    setPasswordResetAccount(item);
                                    setAccountPasswordDraft({ ...emptyAccountPasswordDraft });
                                    setAccountError('');
                                  }}
                                  disabled={accountBusy}
                                >
                                  Reset password
                                </button>
                              )}
                              <button
                                type="button"
                                className="secondary-btn"
                                onClick={() => {
                                  setEditingAccount(item);
                                  setAccountEditDraft({
                                    loginIdentifier: item.login_identifier || item.username || '',
                                    fullName: item.full_name || item.username || '',
                                    role: String(item.role || '').toLowerCase(),
                                    phoneNumber: item.phone_number || '',
                                    department: item.department || '',
                                    password: '',
                                    confirmPassword: ''
                                  });
                                  setAccountError('');
                                  setAccountListError('');
                                }}
                                disabled={accountBusy}
                              >
                                Edit
                              </button>
                              <button
                                type="button"
                                className="text-button account-delete-button"
                                onClick={() => handleDeleteManagedAccount(item)}
                                disabled={accountBusy}
                              >
                                Delete
                              </button>
                            </div>
                          )}
                        </div>
                      )) : <p className="empty-state">No {group.role} accounts.</p>}
                    </section>
                  )) : (
                    <p className="empty-state" role="status">
                      {normalizedAccountSearch
                        ? 'No accounts match your search and selected role.'
                        : 'No accounts are available for this role.'}
                    </p>
                  )}
              </div>
            </div>
          </section>

          <section className="content-grid admin-schedule-vehicle-grid">
            <div className="panel-block" id="vehicles">
              <div className="panel-heading">
                <h3>Vehicle management</h3>
              </div>
              <form className="app-form" onSubmit={handleSaveVehicle}>
                <div className="form-row">
                  <label>
                    Plate number
                    <input
                      value={vehicleDraft.plateNumber}
                      onChange={(event) => setVehicleDraft({ ...vehicleDraft, plateNumber: event.target.value.toUpperCase() })}
                      autoCapitalize="characters"
                      maxLength={20}
                      required
                    />
                  </label>
                  <label>
                    Model
                    <input
                      value={vehicleDraft.model}
                      onChange={(event) => setVehicleDraft({ ...vehicleDraft, model: event.target.value.toUpperCase() })}
                      autoCapitalize="characters"
                      maxLength={100}
                      required
                    />
                  </label>
                </div>
                <label>
                  Vehicle type
                  <input
                    value={vehicleDraft.vehicleType}
                    onChange={(event) => setVehicleDraft({ ...vehicleDraft, vehicleType: event.target.value.toUpperCase() })}
                    autoCapitalize="characters"
                    maxLength={50}
                    placeholder="Van, bus, sedan…"
                  />
                </label>
                {vehicleError && <p className="form-message error-message" role="alert">{vehicleError}</p>}
                <div className="vehicle-form-actions">
                  <button
                    type="button"
                    className="secondary-btn vehicle-assigned-vehicles-button"
                    onClick={() => {
                      setAssignedVehicleMaintenanceError('');
                      setIsAssignedVehiclesModalOpen(true);
                    }}
                  >
                    <CarFront size={16} aria-hidden="true" />
                    Assigned vehicles
                  </button>
                  <button type="submit" className="primary-btn admin-btn" disabled={vehicleBusy}>
                    {vehicleBusy ? 'Saving…' : editingVehicle ? 'Save changes' : 'Add vehicle'}
                  </button>
                  {editingVehicle && (
                    <button
                      type="button"
                      className="vehicle-cancel-button"
                      onClick={handleCancelVehicleEdit}
                      disabled={vehicleBusy}
                    >
                      Cancel edit
                    </button>
                  )}
                </div>
              </form>
              <div className="history-list">
                {managedVehicles.length ? managedVehicles.map((vehicle) => {
                  const isNewVehicle = highlightedVehicleId === vehicle.id;
                  const isUnderMaintenance = vehicle.status === 'under_maintenance';
                  return (
                    <div
                      key={vehicle.id}
                      ref={isNewVehicle ? highlightedVehicleRowRef : null}
                      className={`history-item${isNewVehicle ? ' is-new-vehicle' : ''}`}
                    >
                      <div className="vehicle-history-copy">
                        <div className="vehicle-history-title">
                          <strong>{vehicle.plate_number} · {vehicle.model}</strong>
                          {isNewVehicle && <span className="vehicle-new-badge">NEW</span>}
                        </div>
                        <small>{vehicle.vehicle_type}</small>
                      </div>
                      <div className="vehicle-history-actions">
                        <span>{vehicle.status.replaceAll('_', ' ')}</span>
                        <button
                          type="button"
                          aria-label={`Edit ${vehicle.plate_number}`}
                          onClick={() => handleEditVehicle(vehicle)}
                          disabled={vehicleBusy}
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          className={`vehicle-maintenance-button${isUnderMaintenance ? ' is-under-maintenance' : ''}`}
                          aria-label={
                            isUnderMaintenance
                              ? `Mark ${vehicle.plate_number} available`
                              : `Mark ${vehicle.plate_number} under maintenance`
                          }
                          onClick={() => handleToggleVehicleMaintenance(vehicle)}
                          disabled={vehicleBusy}
                        >
                          {isUnderMaintenance ? 'Mark available' : 'Maintenance'}
                        </button>
                        <button
                          type="button"
                          className="vehicle-delete-button"
                          aria-label={`Delete ${vehicle.plate_number}`}
                          onClick={() => handleDeleteVehicle(vehicle)}
                          disabled={vehicleBusy}
                        >
                          Delete
                        </button>
                      </div>
                    </div>
                  );
                }) : (
                  <p className="empty-state">
                    No available or under-maintenance vehicles are currently listed.
                  </p>
                )}
              </div>
            </div>

            <div className="panel-block" id="schedules">
              <div className="schedule-page-heading">
                <div>
                  <h3>Trip Schedules</h3>
                  <p>Plan, view, and manage your upcoming trips.</p>
                </div>
                <div className="schedule-heading-actions">
                  <button
                    type="button"
                    className="schedule-refresh-btn schedule-history-btn"
                    onClick={() => {
                      setIsApprovedTicketHistoryDatePickerOpen(false);
                      setIsApprovedTicketHistoryOpen(true);
                    }}
                    aria-label={`View approved ticket history (${approvedTicketHistory.length} tickets)`}
                    title="Approved ticket history"
                  >
                    <History size={18} aria-hidden="true" />
                    <span className="schedule-history-count" aria-hidden="true">
                      {approvedTicketHistory.length > 99 ? '99+' : approvedTicketHistory.length}
                    </span>
                  </button>
                  <button type="button" className="schedule-refresh-btn" onClick={() => setRefreshKey((key) => key + 1)} aria-label="Refresh schedules">
                    <Bell size={18} aria-hidden="true" />
                  </button>
                </div>
              </div>

              <div className="schedule-toolbar">
                <div className="schedule-view-tabs" role="group" aria-label="Schedule view">
                  <button type="button" className={scheduleViewMode === 'calendar' ? 'active' : ''} onClick={() => setScheduleViewMode('calendar')}>
                    <CalendarDays size={17} aria-hidden="true" /> Calendar
                  </button>
                  <button type="button" className={scheduleViewMode === 'list' ? 'active' : ''} onClick={() => setScheduleViewMode('list')}>
                    <List size={17} aria-hidden="true" /> List
                  </button>
                  <button type="button" onClick={() => {
                    setScheduleViewMode('map');
                    navigateAdminPage('live-monitor', liveTripCount);
                  }}>
                    <MapPin size={17} aria-hidden="true" /> Map
                  </button>
                </div>
                <div className="schedule-toolbar-date">
                  <button type="button" aria-label="Previous month" onClick={() => {
                    const next = new Date(scheduleCalendarYear, scheduleCalendarMonthIndex - 1, 1);
                    setScheduleExportDate(`${next.getFullYear()}-${String(next.getMonth() + 1).padStart(2, '0')}-01`);
                  }}>
                    <ChevronLeft size={18} aria-hidden="true" />
                  </button>
                  <button type="button" onClick={() => setScheduleExportDate(todayKey)}>Today</button>
                  <button type="button" aria-label="Next month" onClick={() => {
                    const next = new Date(scheduleCalendarYear, scheduleCalendarMonthIndex + 1, 1);
                    setScheduleExportDate(`${next.getFullYear()}-${String(next.getMonth() + 1).padStart(2, '0')}-01`);
                  }}>
                    <ChevronRight size={18} aria-hidden="true" />
                  </button>
                  <span>{scheduleCalendarMonthLabel}</span>
                </div>
              </div>

              <div className={`schedule-reference-layout${highlightedScheduleIds.length ? ' has-new-schedule' : ''}`}>
                <aside className="schedule-filter-panel">
                  <h4><Filter size={16} aria-hidden="true" /> Filters</h4>
                  <label>
                    <span>Vehicle</span>
                    <select value={scheduleVehicleFilter} onChange={(event) => setScheduleVehicleFilter(event.target.value)}>
                      <option value="all">All Vehicles</option>
                      {scheduleVehicleOptions.map((vehicle) => (
                        <option key={vehicle.id} value={vehicle.id}>{vehicle.label}</option>
                      ))}
                    </select>
                  </label>
                  <label>
                    <span>Driver</span>
                    <select value={scheduleDriverFilter} onChange={(event) => setScheduleDriverFilter(event.target.value)}>
                      <option value="all">All Drivers</option>
                      {scheduleDriverOptions.map((driver) => (
                        <option key={driver.id} value={driver.id}>{driver.label}</option>
                      ))}
                    </select>
                  </label>
                  <fieldset>
                    <legend>Trip Status</legend>
                    {[
                      ['scheduled', 'Scheduled'],
                      ['on_going', 'On Going'],
                      ['completed', 'Completed'],
                      ['cancelled', 'Cancelled']
                    ].map(([key, label]) => (
                      <label className="schedule-status-filter" key={key}>
                        <span><i className={`status-dot status-${key}`} />{label}</span>
                        <input
                          type="checkbox"
                          checked={scheduleStatusFilters[key]}
                          onChange={(event) => setScheduleStatusFilters((current) => ({ ...current, [key]: event.target.checked }))}
                        />
                      </label>
                    ))}
                  </fieldset>
                  <button
                    type="button"
                    className="schedule-reset-btn"
                    onClick={() => {
                      setScheduleVehicleFilter('all');
                      setScheduleDriverFilter('all');
                      setScheduleStatusFilters({ scheduled: true, on_going: true, completed: true, cancelled: true });
                    }}
                  >
                    Reset Filters
                  </button>
                </aside>

                <div className="schedule-calendar-wrap">
                  {scheduleViewMode === 'calendar' ? (
                    <div className="schedule-calendar" role="grid" aria-label={scheduleCalendarMonthLabel}>
                      {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((day) => (
                        <div className="schedule-calendar-weekday" role="columnheader" key={day}>{day}</div>
                      ))}
                      {scheduleCalendarDays.map(({ date, key }) => {
                        const dayTrips = scheduleFilteredTrips.filter((trip) => getScheduleDateKey(trip) === key);
                        const outsideMonth = date.getMonth() !== scheduleCalendarMonthIndex;
                        const hasNewSchedule = dayTrips.some((trip) => highlightedScheduleIds.includes(trip.id));
                        return (
                          <button
                            type="button"
                            role="gridcell"
                            key={key}
                            className={`schedule-calendar-day${outsideMonth ? ' outside-month' : ''}${key === todayKey ? ' is-today' : ''}${hasNewSchedule ? ' has-new-schedule' : ''}`}
                            onClick={() => {
                              if (dayTrips.length) setScheduleDayDetail({ date: key, status: 'all' });
                              else setScheduleExportDate(key);
                            }}
                            aria-label={`${formatDate(key)}, ${dayTrips.length} trips`}
                          >
                            <span className="schedule-day-number">{date.getDate()}</span>
                            {dayTrips.slice(0, 3).map((trip) => (
                              <span
                                key={trip.id}
                                className={`schedule-calendar-trip status-${['outbound', 'at_destination', 'returning'].includes(trip.status) ? 'on_going' : trip.status}${highlightedScheduleIds.includes(trip.id) ? ' is-new-schedule' : ''}`}
                                onClick={(event) => {
                                  event.stopPropagation();
                                  const status = ['outbound', 'at_destination', 'returning'].includes(trip.status)
                                    ? 'on_going'
                                    : trip.status;
                                  setScheduleDayDetail({
                                    date: getScheduleDateKey(trip),
                                    status
                                  });
                                }}
                              >
                                <i />
                                <strong>{formatTime(trip.departure_at)}</strong>
                                <small>{getRoute(trip)}</small>
                                {highlightedScheduleIds.includes(trip.id) && <b className="schedule-new-badge">NEW</b>}
                              </span>
                            ))}
                            {dayTrips.length > 3 && (
                              <span className="schedule-calendar-more">+{dayTrips.length - 3} more</span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="schedule-list schedule-reference-list">
                      {scheduleFilteredTrips.length ? scheduleFilteredTrips.map((trip) => {
                        const isTrackableTrip = ['outbound', 'at_destination', 'returning'].includes(trip.status);
                        return (
                          <div key={trip.id} className="history-item schedule-item">
                            <div>
                              <strong>{getRoute(trip)}</strong>
                              <small>{trip.driver_name || 'Driver'} · {trip.vehicle_plate_number || 'Vehicle'}</small>
                            </div>
                            <div className="schedule-meta">
                              <span>{formatDate(trip.departure_at)} · {formatTime(trip.departure_at)}</span>
                              <em>{getTripStatusLabel(trip.status)}</em>
                            </div>
                            <div className="schedule-item-actions">
                              {trip.driver_id && (
                                <button type="button" className="secondary-btn" onClick={() => handleShowTripTicket(trip)}>Print ticket</button>
                              )}
                              <button
                                type="button"
                                className="secondary-btn"
                                onClick={isTrackableTrip
                                  ? () => navigateAdminPage('live-monitor', liveTripCount)
                                  : () => setScheduleDayDetail({
                                    date: getScheduleDateKey(trip),
                                    status: trip.status === 'completed'
                                      ? 'completed'
                                      : trip.status === 'cancelled'
                                        ? 'cancelled'
                                        : 'scheduled'
                                  })}
                              >
                                {isTrackableTrip ? 'View on dashboard' : 'View trip'}
                              </button>
                            </div>
                          </div>
                        );
                      }) : <p className="empty-state">No trips match the selected filters.</p>}
                    </div>
                  )}
                </div>

                <aside className="schedule-trip-legend">
                  <h4>Trip Legend</h4>
                  <span><i className="status-dot status-scheduled" />Scheduled</span>
                  <span><i className="status-dot status-on_going" />On Going</span>
                  <span><i className="status-dot status-completed" />Completed</span>
                  <span><i className="status-dot status-cancelled" />Cancelled</span>
                </aside>
              </div>
            </div>
          </section>

          <section className="panel-block admin-trip-history-panel">
            <div className="panel-heading">
              <h3>Ticket history</h3>
            </div>
            <div className="profile-card admin-history">
              <div>
                <span className="small-label">Total requests</span>
                <strong>{userData.tickets.length}</strong>
              </div>
              <div>
                <span className="small-label">Completed</span>
                <strong>{completedTickets}</strong>
              </div>
              <div>
                <span className="small-label">Rejected</span>
                <strong>{userData.tickets.filter((ticket) => ticket.status === 'rejected').length}</strong>
              </div>
            </div>
          </section>
            </main>
          </div>
        </div>

        {unseenPendingTickets.length > 0 && (
          <div className="admin-ticket-request-toast" role="status" aria-live="polite" aria-atomic="true">
            <span className="admin-ticket-request-toast-icon">
              <Bell size={20} aria-hidden="true" />
            </span>
            <div className="admin-ticket-request-toast-copy">
              <strong>
                {unseenPendingTickets.length === 1 ? 'New trip ticket request' : 'New trip ticket requests'}
              </strong>
              <span>
                {unseenPendingTickets.length} pending {unseenPendingTickets.length === 1 ? 'request is' : 'requests are'} waiting for review.
              </span>
              <a href="#schedules" onClick={handleReviewPendingTickets}>Review in Trip Management</a>
            </div>
          </div>
        )}

        {renderTicketDetailsModal(
          viewingTicket,
          viewingTicket ? requesterName(viewingTicket) : 'Ticket details'
        )}
        {renderTripTicketModal(tripTicket)}

        {isAssignedVehiclesModalOpen && (
          <div
            className="modal-backdrop"
            onMouseDown={(event) => {
              if (
                event.target === event.currentTarget
                && !assignedVehicleMaintenanceBusyId
              ) {
                setIsAssignedVehiclesModalOpen(false);
              }
            }}
          >
            <section
              className="booking-modal panel-block assigned-vehicle-modal"
              role="dialog"
              aria-modal="true"
              aria-labelledby="assigned-vehicle-title"
            >
              <div className="panel-heading">
                <div>
                  <span className="badge admin-badge">Vehicle assignments</span>
                  <h2 id="assigned-vehicle-title">Assigned vehicles</h2>
                </div>
                <button
                  type="button"
                  onClick={() => setIsAssignedVehiclesModalOpen(false)}
                  disabled={Boolean(assignedVehicleMaintenanceBusyId)}
                >
                  Close
                </button>
              </div>
              <p className="booking-intro">
                Upcoming and active trip assignments are listed here. Emergency maintenance changes the vehicle status but leaves the trip assignment unchanged.
              </p>
              {assignedVehicleMaintenanceError && (
                <p className="form-message error-message assigned-vehicle-maintenance-error" role="alert">
                  {assignedVehicleMaintenanceError}
                </p>
              )}
              <div className="assigned-vehicle-list">
                {userData.loading ? (
                  <p className="empty-state">Loading assigned vehicles…</p>
                ) : assignedVehicleTrips.length ? assignedVehicleTrips.map(({ trip, vehicle }) => {
                  const driverName = trip.driver_name
                    || userData.profiles.find((profile) => profile.id === trip.driver_id)?.full_name
                    || 'Driver not assigned';
                  const travelDate = getScheduleDateKey(trip);
                  const isUnderMaintenance = vehicle.status === 'under_maintenance';
                  const isUpdating = assignedVehicleMaintenanceBusyId === vehicle.id;
                  return (
                    <article className="history-item assigned-vehicle-item" key={trip.id}>
                      <div className="assigned-vehicle-copy">
                        <strong>{vehicle.plate_number} · {vehicle.model}</strong>
                        <small>{driverName} · {getRoute(trip)}</small>
                        <small>
                          {travelDate ? formatDate(travelDate) : 'Date unavailable'}
                          {' · '}
                          {formatTime(trip.departure_at)}
                          {' · '}
                          {getTripStatusLabel(trip.status)}
                          {' · Vehicle '}
                          {vehicle.status.replaceAll('_', ' ')}
                        </small>
                      </div>
                      <button
                        type="button"
                        className={`vehicle-emergency-maintenance-button${isUnderMaintenance ? ' is-reported' : ''}`}
                        aria-label={
                          isUnderMaintenance
                            ? `${vehicle.plate_number} is already under maintenance`
                            : `Report emergency maintenance for ${vehicle.plate_number}`
                        }
                        onClick={() => handleEmergencyVehicleMaintenance(vehicle)}
                        disabled={isUnderMaintenance || Boolean(assignedVehicleMaintenanceBusyId)}
                      >
                        {isUpdating
                          ? 'Updating…'
                          : isUnderMaintenance
                            ? 'Already under maintenance'
                            : 'Emergency maintenance'}
                      </button>
                    </article>
                  );
                }) : (
                  <p className="empty-state">No vehicles are assigned to upcoming or active trips.</p>
                )}
              </div>
            </section>
          </div>
        )}

        {isApprovedTicketHistoryOpen && (
          <div
            className="modal-backdrop approved-ticket-history-backdrop"
            onMouseDown={(event) => {
              if (event.target === event.currentTarget) {
                setIsApprovedTicketHistoryDatePickerOpen(false);
                setIsApprovedTicketHistoryOpen(false);
              }
            }}
          >
            <section
              className="booking-modal panel-block approved-ticket-history-modal approved-ticket-history-print"
              role="dialog"
              aria-modal="true"
              aria-labelledby="approved-ticket-history-title"
            >
              <div className="panel-heading">
                <div>
                  <span className="badge admin-badge">Approved</span>
                  <h2 id="approved-ticket-history-title">Ticket history</h2>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setIsApprovedTicketHistoryDatePickerOpen(false);
                    setIsApprovedTicketHistoryOpen(false);
                  }}
                >
                  Close
                </button>
              </div>
              <p className="booking-intro">
                Search by requester name, username, or ticket number, and filter by travel date.
              </p>
              <label className="approved-ticket-history-search" htmlFor="approved-ticket-history-search">
                <span>Search tickets</span>
                <span className="approved-ticket-history-search-field">
                  <Search size={16} aria-hidden="true" />
                  <input
                    id="approved-ticket-history-search"
                    type="search"
                    value={approvedTicketHistorySearch}
                    onChange={(event) => setApprovedTicketHistorySearch(event.target.value)}
                    placeholder="Name, username, or full TKT / last 4"
                    aria-label="Search by name, username, full ticket code, or its last 4 characters"
                  />
                </span>
              </label>
              <div className="approved-ticket-history-controls">
                <div className="approved-ticket-history-range-picker">
                  <button
                    type="button"
                    className="approved-ticket-history-range-trigger"
                    aria-haspopup="dialog"
                    aria-expanded={isApprovedTicketHistoryDatePickerOpen}
                    aria-controls="approved-ticket-history-calendar"
                    aria-label={`Choose travel date range. ${approvedTicketHistoryCalendarRangeLabel}`}
                    onClick={() => {
                      if (isApprovedTicketHistoryDatePickerOpen) {
                        setIsApprovedTicketHistoryDatePickerOpen(false);
                      } else {
                        openApprovedTicketHistoryDatePicker();
                      }
                    }}
                  >
                    <CalendarDays size={18} aria-hidden="true" />
                    <span>
                      <small>Travel date</small>
                      <strong>{approvedTicketHistoryCalendarRangeLabel}</strong>
                    </span>
                  </button>
                  {isApprovedTicketHistoryDatePickerOpen && (
                    <div
                      id="approved-ticket-history-calendar"
                      className="approved-ticket-history-calendar"
                      role="dialog"
                      aria-label="Choose travel date range"
                      onKeyDown={(event) => {
                        if (event.key === 'Escape') {
                          event.stopPropagation();
                          setIsApprovedTicketHistoryDatePickerOpen(false);
                        }
                      }}
                    >
                      <header>
                        <button
                          type="button"
                          aria-label="Previous month"
                          onClick={() => setApprovedTicketHistoryCalendarMonth(
                            new Date(calendarYear, calendarMonth - 1, 1)
                          )}
                        >
                          <ChevronLeft size={17} aria-hidden="true" />
                        </button>
                        <strong>{approvedTicketHistoryCalendarTitle}</strong>
                        <button
                          type="button"
                          aria-label="Next month"
                          onClick={() => setApprovedTicketHistoryCalendarMonth(
                            new Date(calendarYear, calendarMonth + 1, 1)
                          )}
                        >
                          <ChevronRight size={17} aria-hidden="true" />
                        </button>
                      </header>
                      <div className="approved-ticket-history-calendar-weekdays" aria-hidden="true">
                        {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((day) => (
                          <span key={day}>{day}</span>
                        ))}
                      </div>
                      <div className="approved-ticket-history-calendar-days">
                        {approvedTicketHistoryCalendarDays.map(({ date, key, isCurrentMonth }) => {
                          const isRangeStart = key === approvedTicketHistoryFrom;
                          const isRangeEnd = key === approvedTicketHistoryTo;
                          const isInRange = Boolean(
                            approvedTicketHistoryFrom
                            && approvedTicketHistoryTo
                            && key > approvedTicketHistoryFrom
                            && key < approvedTicketHistoryTo
                          );
                          const dayClassName = [
                            'approved-ticket-history-calendar-day',
                            !isCurrentMonth && 'is-outside-month',
                            isInRange && 'is-in-range',
                            (isRangeStart || isRangeEnd) && 'is-range-edge'
                          ].filter(Boolean).join(' ');

                          return (
                            <button
                              key={key}
                              type="button"
                              className={dayClassName}
                              aria-label={formatDate(key)}
                              aria-pressed={isRangeStart || isRangeEnd}
                              onClick={() => selectApprovedTicketHistoryCalendarDate(key)}
                            >
                              {date.getDate()}
                            </button>
                          );
                        })}
                      </div>
                      <p>
                        {approvedTicketHistoryFrom && !approvedTicketHistoryTo
                          ? 'Choose an end date.'
                          : 'Choose a start date.'}
                      </p>
                    </div>
                  )}
                </div>
                <button
                  type="button"
                  className="secondary-btn"
                  onClick={() => {
                    setApprovedTicketHistoryFrom('');
                    setApprovedTicketHistoryTo('');
                    setIsApprovedTicketHistoryDatePickerOpen(false);
                  }}
                  disabled={!approvedTicketHistoryFrom && !approvedTicketHistoryTo}
                >
                  Clear dates
                </button>
              </div>
              {approvedTicketHistoryDateRangeInvalid && (
                <p className="approved-ticket-history-error" role="alert">
                  The from date must be on or before the to date.
                </p>
              )}
              <p className="approved-ticket-history-range">
                {filteredApprovedTicketHistory.length} matching tickets · Travel date: {approvedTicketHistoryRangeLabel}
                {normalizedApprovedTicketHistorySearch && ` · Search: ${approvedTicketHistorySearch.trim()}`}
              </p>
              <div className="approved-ticket-history-actions">
                <button
                  type="button"
                  className="secondary-btn"
                  onClick={handleDownloadApprovedTicketHistory}
                  disabled={approvedTicketHistoryDateRangeInvalid || !filteredApprovedTicketHistory.length}
                >
                  <Download size={16} aria-hidden="true" />
                  Download CSV
                </button>
                <button
                  type="button"
                  className="primary-btn"
                  onClick={handlePrintApprovedTicketHistory}
                  disabled={approvedTicketHistoryDateRangeInvalid || !filteredApprovedTicketHistory.length}
                >
                  <FileText size={16} aria-hidden="true" />
                  Save PDF
                </button>
              </div>
              <div className="schedule-day-detail-list approved-ticket-history-list">
                {userData.loading ? (
                  <p className="empty-state">Loading approved tickets…</p>
                ) : filteredApprovedTicketHistory.length ? filteredApprovedTicketHistory.map((ticket) => {
                  const linkedSchedule = getApprovedTicketSchedule(ticket);
                  const ticketDate = getApprovedTicketDateKey(ticket);
                  const ticketReference = ticket.ticket_code || ticket.ticket_number || ticket.id;
                  return (
                    <div key={ticket.id} className="history-item schedule-item">
                      <div className="schedule-completed-route">
                        <strong>{getRoute(ticket)}</strong>
                        <small>{requesterName(ticket)} · {ticketReference}</small>
                      </div>
                      <div className="schedule-meta">
                        <span>{ticketDate ? formatDate(ticketDate) : 'Date unavailable'}</span>
                        <em>{ticket.status === 'completed' ? 'Completed' : 'Approved'}</em>
                      </div>
                      <div className="schedule-item-actions">
                        <button
                          type="button"
                          className="secondary-btn"
                          onClick={() => {
                            setIsApprovedTicketHistoryDatePickerOpen(false);
                            setIsApprovedTicketHistoryOpen(false);
                            if (linkedSchedule) handleShowTripTicket(linkedSchedule);
                            else setViewingTicket(ticket);
                          }}
                        >
                          View ticket
                        </button>
                      </div>
                    </div>
                  );
                }) : (
                  <p className="empty-state">
                    {approvedTicketHistory.length
                      ? normalizedApprovedTicketHistorySearch
                        ? 'No approved tickets match your search and selected dates.'
                        : 'No approved tickets match the selected travel dates.'
                      : 'No approved tickets yet.'}
                  </p>
                )}
              </div>
            </section>
          </div>
        )}

        {scheduleDayDetail && (() => {
          const { date, status } = scheduleDayDetail;
          const statusLabel = status === 'all'
            ? 'Trips'
            : status === 'on_going'
              ? 'On-going trips'
              : `${getTripStatusLabel(status)} trips`;
          const detailTrips = userData.schedules
            .filter((trip) => (
              getScheduleDateKey(trip) === date
              && (status === 'all'
                || (status === 'on_going'
                  ? ['outbound', 'at_destination', 'returning'].includes(trip.status)
                  : trip.status === status))
            ))
            .sort((left, right) => new Date(right.departure_at || right.scheduled_date || 0) - new Date(left.departure_at || left.scheduled_date || 0));

          return (
            <div
              className="modal-backdrop"
              onMouseDown={(event) => {
                if (event.target === event.currentTarget) setScheduleDayDetail(null);
              }}
            >
              <section
                className="booking-modal panel-block schedule-day-detail-modal"
                role="dialog"
                aria-modal="true"
                aria-labelledby="schedule-day-detail-title"
              >
                <div className="panel-heading">
                  <div>
                    <span className="badge admin-badge">{statusLabel}</span>
                    <h2 id="schedule-day-detail-title">{formatDate(date)}</h2>
                  </div>
                  <button type="button" onClick={() => setScheduleDayDetail(null)}>Close</button>
                </div>
                <p className="booking-intro">
                  {detailTrips.length} {detailTrips.length === 1 ? 'trip' : 'trips'} for this date
                </p>
                <div className="schedule-day-detail-list">
                  {detailTrips.map((trip) => (
                    <div key={trip.id} className="history-item schedule-item">
                      <div className="schedule-completed-route">
                        <strong>{getRoute(trip)}</strong>
                        <small>{trip.driver_name || 'Driver'} · {trip.vehicle_plate_number || 'Vehicle'}</small>
                      </div>
                      <div className="schedule-meta">
                        <span>{formatTime(trip.departure_at)}</span>
                        <em>{getTripStatusLabel(trip.status)}</em>
                      </div>
                      <div className="schedule-item-actions">
                        {trip.driver_id && (
                          <button type="button" className="secondary-btn" onClick={() => handleShowTripTicket(trip)}>Print ticket</button>
                        )}
                        <button type="button" className="secondary-btn" onClick={() => handleViewTicket(trip)}>View trip</button>
                      </div>
                    </div>
                  ))}
                  {!detailTrips.length && <p className="empty-state">No trips match this status.</p>}
                </div>
              </section>
            </div>
          );
        })()}

        {rejectionTicket && (
          <div
            className="modal-backdrop"
            onMouseDown={(event) => {
              if (event.target === event.currentTarget) handleCloseTicketRejection();
            }}
          >
            <section
              className="booking-modal panel-block rejection-modal"
              role="dialog"
              aria-modal="true"
              aria-labelledby="rejection-title"
            >
              <div className="panel-heading">
                <div>
                  <span className="badge admin-badge">Reject request</span>
                  <h2 id="rejection-title">{getRoute(rejectionTicket)}</h2>
                </div>
                <button type="button" onClick={handleCloseTicketRejection} disabled={workflowBusy}>Close</button>
              </div>
              <p className="booking-intro">
                Explain why this request is being rejected. The requester will receive this reason.
              </p>
              <form className="app-form" onSubmit={handleRejectTicket}>
                <label>
                  Rejection reason
                  <textarea
                    value={rejectionReason}
                    onChange={(event) => {
                      setRejectionReason(event.target.value);
                      setWorkflowError('');
                    }}
                    maxLength={500}
                    rows={4}
                    required
                    autoFocus
                  />
                  <small>Required · up to 500 characters</small>
                </label>
                {workflowError && <p className="form-message error-message" role="alert">{workflowError}</p>}
                <div className="modal-actions">
                  <button
                    type="button"
                    className="secondary-btn"
                    onClick={handleCloseTicketRejection}
                    disabled={workflowBusy}
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="primary-btn rejection-confirm-button"
                    disabled={workflowBusy}
                  >
                    {workflowBusy ? 'Rejecting…' : 'Reject request'}
                  </button>
                </div>
              </form>
            </section>
          </div>
        )}

        {assignmentTicket && (
          <div
            className="modal-backdrop"
            onMouseDown={(event) => {
              if (event.target === event.currentTarget && !workflowBusy) setAssignmentTicket(null);
            }}
          >
            <section className="booking-modal panel-block" role="dialog" aria-modal="true" aria-labelledby="assignment-title">
              <div className="panel-heading">
                <div>
                  <span className="badge admin-badge">Approve request</span>
                  <h2 id="assignment-title">{getRoute(assignmentTicket)}</h2>
                </div>
                <button type="button" onClick={() => setAssignmentTicket(null)} disabled={workflowBusy}>Close</button>
              </div>
              <p className="booking-intro">
                Assign a Driver and a vehicle. Each Driver and vehicle can have one outstanding assignment per date.
              </p>
              <form className="app-form" onSubmit={handleAssignTicket}>
                <label>
                  Driver
                  <select
                    value={assignmentDraft.driverId}
                    onChange={(event) => setAssignmentDraft({ ...assignmentDraft, driverId: event.target.value })}
                    required
                  >
                    <option value="">
                      {availableAssignmentDrivers.length ? 'Select an available Driver' : 'No Drivers available for this date'}
                    </option>
                    {availableAssignmentDrivers.map((driver) => (
                      <option key={driver.id} value={driver.id}>{driver.full_name || 'Driver'}</option>
                    ))}
                  </select>
                  {!availableAssignmentDrivers.length && (
                    <small>No Drivers are free on this date. Choose another date or complete/cancel an existing assignment.</small>
                  )}
                </label>
                <label>
                  Vehicle
                  <select
                    value={assignmentDraft.vehicleId}
                    onChange={(event) => setAssignmentDraft({ ...assignmentDraft, vehicleId: event.target.value })}
                    required
                  >
                    <option value="">
                      {availableAssignmentVehicles.length
                        ? 'Select an available vehicle'
                        : 'No vehicles available for this date'}
                    </option>
                    {availableAssignmentVehicles.map((vehicle) => (
                      <option key={vehicle.id} value={vehicle.id}>
                        {vehicle.plate_number} · {vehicle.model}
                      </option>
                    ))}
                  </select>
                  {!availableAssignmentVehicles.length && (
                    <small>No vehicles are free on this date. Choose another date or complete/cancel an existing assignment.</small>
                  )}
                </label>
                <label>
                  Departure date and time
                  <input
                    type="datetime-local"
                    min={toLocalDateTimeInput(new Date())}
                    value={assignmentDraft.departureAt}
                    onChange={(event) => {
                      const departureAt = event.target.value;
                      const nextAvailableDrivers = getAvailableDriversForDate(
                        userData.drivers,
                        userData.schedules,
                        departureAt.slice(0, 10),
                        null,
                        userData.leaveRequests
                      );
                      const nextAvailableVehicles = getAvailableVehiclesForDate(
                        userData.vehicles,
                        userData.schedules,
                        departureAt.slice(0, 10)
                      );
                      setAssignmentDraft((currentDraft) => ({
                        ...currentDraft,
                        departureAt,
                        driverId: nextAvailableDrivers.some((driver) => driver.id === currentDraft.driverId)
                          ? currentDraft.driverId
                          : nextAvailableDrivers[0]?.id || '',
                        vehicleId: nextAvailableVehicles.some((vehicle) => vehicle.id === currentDraft.vehicleId)
                          ? currentDraft.vehicleId
                          : nextAvailableVehicles[0]?.id || ''
                      }));
                    }}
                    required
                  />
                </label>
                {workflowError && <p className="form-message error-message" role="alert">{workflowError}</p>}
                <div className="modal-actions">
                  <button
                    type="button"
                    className="secondary-btn"
                    onClick={() => setAssignmentTicket(null)}
                    disabled={workflowBusy}
                  >
                    Cancel
                  </button>
                  <button type="submit" className="primary-btn admin-btn" disabled={workflowBusy}>
                    {workflowBusy ? 'Assigning…' : 'Approve and schedule'}
                  </button>
                </div>
              </form>
            </section>
          </div>
        )}

        {registrationReviewRequest && (
          <div
            className="modal-backdrop"
            onMouseDown={(event) => {
              if (event.target === event.currentTarget && !accountBusy) {
                setRegistrationReviewRequest(null);
                setRegistrationReviewError('');
              }
            }}
          >
            <section
              className="booking-modal panel-block account-modal registration-review-modal"
              role="dialog"
              aria-modal="true"
              aria-labelledby="registration-review-title"
            >
              <div className="panel-heading">
                <div>
                  <span className="badge admin-badge">PTV ID verification</span>
                  <h2 id="registration-review-title">Review PTV ID registration</h2>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setRegistrationReviewRequest(null);
                    setRegistrationReviewError('');
                  }}
                  disabled={accountBusy}
                >
                  Close
                </button>
              </div>
              {registrationReviewRequest.id_image_url ? (
                <img
                  className="registration-id-preview"
                  src={registrationReviewRequest.id_image_url}
                  alt={`Submitted PTV ID photo for ${registrationReviewRequest.full_name || 'the applicant'}`}
                />
              ) : (
                <p className="form-message error-message" role="alert">
                  The submitted ID photo is unavailable. Reload the request list before reviewing.
                </p>
              )}
              <p className="booking-intro">
                Review the photo and enter the details shown on the ID. After approval, you’ll continue to create the account.
              </p>
              <form className="app-form" onSubmit={handleApproveRegistrationRequest}>
                <div className="registration-review-field">
                  <label htmlFor="registration-review-role">Account type after approval</label>
                  <select
                    id="registration-review-role"
                    value={registrationReviewDraft.role}
                    aria-describedby="registration-review-role-help"
                    onChange={(event) => setRegistrationReviewDraft({
                      ...registrationReviewDraft,
                      role: event.target.value,
                      department: event.target.value === 'user'
                        ? registrationReviewDraft.department
                        : ''
                    })}
                    required
                  >
                    <option value="user">User</option>
                    <option value="driver">Driver</option>
                    <option value="guard">Guard</option>
                  </select>
                  <small id="registration-review-role-help">
                    Choose the kind of account to create after this ID is approved.
                  </small>
                </div>
                <div className="registration-review-field">
                  <label htmlFor="registration-review-employee-id">PTV employee ID</label>
                  <input
                    id="registration-review-employee-id"
                    type="text"
                    autoComplete="off"
                    pattern="[A-Za-z0-9][A-Za-z0-9._\/\-]{1,63}"
                    maxLength={64}
                    value={registrationReviewDraft.employeeId}
                    aria-describedby="registration-review-employee-id-help"
                    onChange={(event) => setRegistrationReviewDraft({
                      ...registrationReviewDraft,
                      employeeId: event.target.value
                    })}
                    required
                  />
                  <small id="registration-review-employee-id-help">
                    Enter the ID number exactly as it appears on the photo.
                  </small>
                </div>
                <div className="registration-review-field">
                  <label htmlFor="registration-review-full-name">Applicant full name</label>
                  <input
                    id="registration-review-full-name"
                    type="text"
                    autoComplete="name"
                    maxLength={150}
                    value={registrationReviewDraft.fullName}
                    aria-describedby="registration-review-full-name-help"
                    onChange={(event) => setRegistrationReviewDraft({
                      ...registrationReviewDraft,
                      fullName: event.target.value
                    })}
                    required
                  />
                  <small id="registration-review-full-name-help">
                    Use the name shown on the PTV ID.
                  </small>
                </div>
                <div className="registration-review-field">
                  <label htmlFor="registration-review-phone-number">Contact phone number</label>
                  <input
                    id="registration-review-phone-number"
                    type="tel"
                    autoComplete="tel"
                    inputMode="numeric"
                    pattern="[0-9]*"
                    minLength={7}
                    maxLength={15}
                    value={registrationReviewDraft.phoneNumber}
                    aria-describedby="registration-review-phone-number-help"
                    onChange={(event) => setRegistrationReviewDraft({
                      ...registrationReviewDraft,
                      phoneNumber: event.target.value.replace(/\D/g, '').slice(0, 15)
                    })}
                    required
                  />
                  <small id="registration-review-phone-number-help">
                    Enter a contact number with 7 to 15 digits.
                  </small>
                </div>
                {registrationReviewDraft.role === 'user' && (
                  <div className="registration-review-field">
                    <label htmlFor="registration-review-department">Department</label>
                    <input
                      id="registration-review-department"
                      type="text"
                      list="registration-review-departments"
                      autoCapitalize="characters"
                      maxLength={50}
                      value={registrationReviewDraft.department}
                      aria-describedby="registration-review-department-help"
                      onChange={(event) => setRegistrationReviewDraft({
                        ...registrationReviewDraft,
                        department: event.target.value
                      })}
                      required
                    />
                    <small id="registration-review-department-help">
                      Choose a department or enter a custom name in uppercase.
                    </small>
                    <datalist id="registration-review-departments">
                      {userDepartments.map((department) => <option key={department} value={department} />)}
                    </datalist>
                  </div>
                )}
                {registrationReviewError && (
                  <p className="form-message error-message" role="alert">{registrationReviewError}</p>
                )}
                <div className="account-actions">
                  <button
                    type="button"
                    className="secondary-btn"
                    onClick={() => {
                      setRegistrationReviewRequest(null);
                      setRegistrationReviewError('');
                    }}
                    disabled={accountBusy}
                  >
                    Cancel
                  </button>
                  <button type="submit" className="primary-btn admin-btn" disabled={accountBusy}>
                    {accountBusy ? 'Approving…' : 'Approve ID and continue'}
                  </button>
                </div>
              </form>
            </section>
          </div>
        )}

        {isAccountModalOpen && (
          <div
            className="modal-backdrop"
            onMouseDown={(event) => {
              if (event.target === event.currentTarget && !accountBusy) setIsAccountModalOpen(false);
            }}
          >
            <section
              className="booking-modal panel-block account-modal"
              role="dialog"
              aria-modal="true"
              aria-labelledby="account-title"
            >
              <div className="panel-heading">
                <div>
                  <span className="badge admin-badge">Account management</span>
                  <h2 id="account-title">
                    {accountDraft.registrationRequestId ? 'Create account from approved PTV ID' : 'Create an account'}
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => setIsAccountModalOpen(false)}
                  disabled={accountBusy}
                >
                  Close
                </button>
              </div>
              <p className="booking-intro">
                {accountDraft.registrationRequestId
                  ? 'Set the login name and password. The approved applicant details are locked to this request.'
                  : 'Add a phone number for User, Driver, and Guard accounts. No email address is required.'}
              </p>
              {accountDraft.registrationRequestId && (
                <p className="form-message success-message" role="status">
                  Approved for {accountDraft.registrationFullName} · PTV ID {accountDraft.registrationEmployeeId}
                </p>
              )}
              <form className="app-form" onSubmit={handleCreateAccount}>
                <label>
                  Account name
                  <input
                    type="text"
                    autoComplete="username"
                    pattern="[A-Za-z0-9._\-]{3,32}"
                    title="Use 3 to 32 letters, numbers, dots, underscores, or hyphens."
                    maxLength={32}
                    placeholder="e.g. driver.jose"
                    value={accountDraft.username}
                    onChange={(event) => setAccountDraft({ ...accountDraft, username: event.target.value })}
                    required
                  />
                </label>
                <label>
                  Password
                  <input
                    type="password"
                    autoComplete="new-password"
                    minLength={8}
                    maxLength={72}
                    pattern={passwordInputPattern}
                    title="Use 8 to 72 characters, including at least one letter, one number, and one special character."
                    value={accountDraft.password}
                    onChange={(event) => setAccountDraft({ ...accountDraft, password: event.target.value })}
                    required
                  />
                  <PasswordStrengthIndicator password={accountDraft.password} />
                  <small>The password is stored securely by Supabase Auth, not in the account list.</small>
                </label>
                <label>
                  Account role
                  <select
                    value={accountDraft.role}
                    disabled={Boolean(accountDraft.registrationRequestId)}
                    onChange={(event) => setAccountDraft({
                      ...accountDraft,
                      role: event.target.value,
                      phoneNumber: event.target.value === 'admin' ? '' : accountDraft.phoneNumber,
                      department: '',
                      customDepartment: '',
                      departmentManual: false
                    })}
                    required
                  >
                    <option value="user">User</option>
                    <option value="driver">Driver</option>
                    <option value="guard">Guard</option>
                    <option value="admin">Admin</option>
                  </select>
                </label>
                {accountDraft.role !== 'admin' && (
                  <label>
                    Phone number
                    <input
                      type="tel"
                      autoComplete="tel"
                      inputMode="numeric"
                      pattern="[0-9]*"
                      title="Enter 7 to 15 digits only."
                      minLength={7}
                      maxLength={15}
                      value={accountDraft.phoneNumber}
                      readOnly={Boolean(accountDraft.registrationRequestId)}
                      onChange={(event) => setAccountDraft({
                        ...accountDraft,
                        phoneNumber: event.target.value.replace(/\D/g, '').slice(0, 15)
                      })}
                      placeholder="639171234567"
                      required
                    />
                    <small>Numbers only, 7 to 15 digits. Include 63 for the Philippine country code.</small>
                  </label>
                )}
                {accountDraft.role === 'user' && (
                  <label>
                    Department
                    <select
                      value={accountDraft.departmentManual ? '__manual__' : accountDraft.department}
                      disabled={Boolean(accountDraft.registrationRequestId)}
                      onChange={(event) => setAccountDraft({
                        ...accountDraft,
                        department: event.target.value === '__manual__' ? '' : event.target.value,
                        customDepartment: '',
                        departmentManual: event.target.value === '__manual__'
                      })}
                      required
                    >
                      <option value="">Select a department</option>
                      {userDepartments.map((department) => (
                        <option key={department} value={department}>{department}</option>
                      ))}
                      {existingCustomDepartments.map((department) => (
                        <option key={department} value={department}>{department}</option>
                      ))}
                      {accountDraft.registrationRequestId
                        && accountDraft.department
                        && !userDepartments.includes(accountDraft.department)
                        && !existingCustomDepartments.includes(accountDraft.department)
                        && <option value={accountDraft.department}>{accountDraft.department}</option>}
                      <option value="__manual__">Add a department manually…</option>
                    </select>
                  </label>
                )}
                {accountDraft.role === 'user' && accountDraft.departmentManual && (
                  <label>
                    New department
                    <input
                      type="text"
                      autoCapitalize="characters"
                      placeholder="e.g. HUMAN RESOURCES"
                      maxLength={50}
                      value={accountDraft.customDepartment}
                      onChange={(event) => setAccountDraft({
                        ...accountDraft,
                        customDepartment: event.target.value.toUpperCase()
                      })}
                      required
                    />
                    <small>Custom department names are entered in uppercase.</small>
                    {isDuplicateManualDepartment && (
                      <small className="form-message error-message" role="alert">
                        This department already exists. Select it from the department list instead.
                      </small>
                    )}
                  </label>
                )}
                {accountError && <p className="form-message error-message" role="alert">{accountError}</p>}
                <div className="modal-actions">
                  <button
                    type="button"
                    className="secondary-btn"
                    onClick={() => setIsAccountModalOpen(false)}
                    disabled={accountBusy}
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="primary-btn"
                    disabled={accountBusy || isDuplicateManualDepartment}
                  >
                    {accountBusy ? 'Creating…' : 'Create account'}
                  </button>
                </div>
              </form>
            </section>
          </div>
        )}

        {editingAccount && (
          <div
            className="modal-backdrop"
            onMouseDown={(event) => {
              if (event.target === event.currentTarget && !accountBusy) {
                setEditingAccount(null);
                setAccountEditDraft({ ...emptyAccountEditDraft });
                setAccountError('');
              }
            }}
          >
            <section
              className="booking-modal panel-block account-modal"
              role="dialog"
              aria-modal="true"
              aria-labelledby="account-edit-title"
            >
              <div className="panel-heading">
                <div>
                  <span className="badge admin-badge">Account management</span>
                  <h2 id="account-edit-title">Edit account</h2>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setEditingAccount(null);
                    setAccountEditDraft({ ...emptyAccountEditDraft });
                    setAccountError('');
                  }}
                  disabled={accountBusy}
                >
                  Close
                </button>
              </div>
              <form className="app-form" onSubmit={handleUpdateAccount}>
                <label>
                  Login name or email
                  <input
                    type="text"
                    autoComplete="username"
                    maxLength={editingAccount.can_manage ? 32 : 254}
                    value={accountEditDraft.loginIdentifier}
                    onChange={(event) => setAccountEditDraft({
                      ...accountEditDraft,
                      loginIdentifier: event.target.value
                    })}
                    required
                  />
                  <small>
                    {editingAccount.can_manage
                      ? 'Use 3 to 32 letters, numbers, dots, underscores, or hyphens.'
                      : 'Use a valid email address or a 3 to 32 character account name.'}
                  </small>
                </label>
                <label>
                  Display name
                  <input
                    type="text"
                    autoComplete="name"
                    maxLength={150}
                    value={accountEditDraft.fullName}
                    onChange={(event) => setAccountEditDraft({
                      ...accountEditDraft,
                      fullName: event.target.value
                    })}
                    required
                  />
                </label>
                <label>
                  Account role
                  <select
                    value={accountEditDraft.role}
                    onChange={(event) => setAccountEditDraft({
                      ...accountEditDraft,
                      role: event.target.value,
                      department: event.target.value === 'user' ? accountEditDraft.department : ''
                    })}
                    required
                  >
                    <option value="user">User</option>
                    <option value="driver">Driver</option>
                    <option value="guard">Guard</option>
                  </select>
                </label>
                <label>
                  Phone number
                  <input
                    type="tel"
                    autoComplete="tel"
                    inputMode="numeric"
                    pattern="[0-9]*"
                    title="Enter 7 to 15 digits only."
                    minLength={7}
                    maxLength={15}
                    value={accountEditDraft.phoneNumber}
                    onChange={(event) => setAccountEditDraft({
                      ...accountEditDraft,
                      phoneNumber: event.target.value.replace(/\D/g, '').slice(0, 15)
                    })}
                    required
                  />
                </label>
                {accountEditDraft.role === 'user' && (
                  <label>
                    Department
                    <input
                      type="text"
                      autoCapitalize="characters"
                      maxLength={50}
                      value={accountEditDraft.department}
                      onChange={(event) => setAccountEditDraft({
                        ...accountEditDraft,
                        department: event.target.value
                      })}
                      required
                    />
                    <small>Custom department names must be uppercase.</small>
                  </label>
                )}
                <label>
                  New password <span>(optional)</span>
                  <input
                    type="password"
                    autoComplete="new-password"
                    minLength={8}
                    maxLength={72}
                    pattern={passwordInputPattern}
                    title="Use 8 to 72 characters, including at least one letter, one number, and one special character."
                    value={accountEditDraft.password}
                    onChange={(event) => setAccountEditDraft({
                      ...accountEditDraft,
                      password: event.target.value
                    })}
                  />
                  <PasswordStrengthIndicator password={accountEditDraft.password} />
                  <small>Leave blank to keep the current password.</small>
                </label>
                <label>
                  Confirm new password
                  <input
                    type="password"
                    autoComplete="new-password"
                    minLength={8}
                    maxLength={72}
                    pattern={passwordInputPattern}
                    title="Use 8 to 72 characters, including at least one letter, one number, and one special character."
                    value={accountEditDraft.confirmPassword}
                    onChange={(event) => setAccountEditDraft({
                      ...accountEditDraft,
                      confirmPassword: event.target.value
                    })}
                  />
                </label>
                {accountError && <p className="form-message error-message" role="alert">{accountError}</p>}
                <div className="modal-actions">
                  <button
                    type="button"
                    className="secondary-btn"
                    onClick={() => {
                      setEditingAccount(null);
                      setAccountEditDraft({ ...emptyAccountEditDraft });
                      setAccountError('');
                    }}
                    disabled={accountBusy}
                  >
                    Cancel
                  </button>
                  <button type="submit" className="primary-btn" disabled={accountBusy}>
                    {accountBusy ? 'Saving…' : 'Save changes'}
                  </button>
                </div>
              </form>
            </section>
          </div>
        )}

        {passwordResetAccount && (
          <div
            className="modal-backdrop"
            onMouseDown={(event) => {
              if (event.target === event.currentTarget && !accountBusy) setPasswordResetAccount(null);
            }}
          >
            <section
              className="booking-modal panel-block account-modal"
              role="dialog"
              aria-modal="true"
              aria-labelledby="account-password-title"
            >
              <div className="panel-heading">
                <div>
                  <span className="badge admin-badge">Account management</span>
                  <h2 id="account-password-title">Reset password</h2>
                </div>
                <button
                  type="button"
                  onClick={() => setPasswordResetAccount(null)}
                  disabled={accountBusy}
                >
                  Close
                </button>
              </div>
              <p className="booking-intro">
                Set a new password for {passwordResetAccount.username}. Share it with the account holder securely.
              </p>
              <form className="app-form" onSubmit={handleResetManagedAccountPassword}>
                <label>
                  New password
                  <input
                    type="password"
                    autoComplete="new-password"
                    minLength={8}
                    maxLength={72}
                    pattern={passwordInputPattern}
                    title="Use 8 to 72 characters, including at least one letter, one number, and one special character."
                    value={accountPasswordDraft.password}
                    onChange={(event) => setAccountPasswordDraft({
                      ...accountPasswordDraft,
                      password: event.target.value
                    })}
                    required
                  />
                  <PasswordStrengthIndicator password={accountPasswordDraft.password} />
                </label>
                <label>
                  Confirm new password
                  <input
                    type="password"
                    autoComplete="new-password"
                    minLength={8}
                    maxLength={72}
                    pattern={passwordInputPattern}
                    title="Use 8 to 72 characters, including at least one letter, one number, and one special character."
                    value={accountPasswordDraft.confirmPassword}
                    onChange={(event) => setAccountPasswordDraft({
                      ...accountPasswordDraft,
                      confirmPassword: event.target.value
                    })}
                    required
                  />
                </label>
                {accountError && <p className="form-message error-message" role="alert">{accountError}</p>}
                <div className="modal-actions">
                  <button
                    type="button"
                    className="secondary-btn"
                    onClick={() => setPasswordResetAccount(null)}
                    disabled={accountBusy}
                  >
                    Cancel
                  </button>
                  <button type="submit" className="primary-btn" disabled={accountBusy}>
                    {accountBusy ? 'Resetting…' : 'Save new password'}
                  </button>
                </div>
              </form>
            </section>
          </div>
        )}

        {isAdminProfileModalOpen && (
          <div
            className="modal-backdrop"
            onMouseDown={(event) => {
              if (event.target === event.currentTarget && !adminProfileBusy && !adminPasswordBusy) {
                handleCloseAdminProfile();
              }
            }}
          >
            <section
              className="booking-modal panel-block account-modal admin-profile-modal"
              role="dialog"
              aria-modal="true"
              aria-labelledby="admin-profile-title"
            >
              <div className="panel-heading">
                <div>
                  <span className="badge admin-badge">Admin account</span>
                  <h2 id="admin-profile-title">Profile &amp; security</h2>
                </div>
                <button
                  type="button"
                  onClick={handleCloseAdminProfile}
                  disabled={adminProfileBusy || adminPasswordBusy}
                >
                  Close
                </button>
              </div>
              <p className="booking-intro">Update your contact details or change your account password.</p>

              <div className="profile-settings-section">
                <h3>Profile details</h3>
                <form className="app-form" onSubmit={handleUpdateAdminProfile}>
                  <label>
                    Full name
                    <input
                      type="text"
                      autoComplete="name"
                      maxLength={120}
                      value={adminProfileDraft.fullName}
                      onChange={(event) => setAdminProfileDraft({ ...adminProfileDraft, fullName: event.target.value })}
                      required
                    />
                  </label>
                  <label>
                    Phone number
                    <div className="admin-phone-input">
                      <span aria-hidden="true">+63</span>
                      <input
                        type="tel"
                        autoComplete="tel-national"
                        inputMode="numeric"
                        pattern="9[0-9]{9}"
                        maxLength={10}
                        aria-label="10-digit mobile number after +63"
                        value={adminProfileDraft.phoneNumber}
                        onChange={(event) => setAdminProfileDraft({
                          ...adminProfileDraft,
                          phoneNumber: normalizePhilippineMobileNumber(event.target.value)
                        })}
                      />
                    </div>
                    <small className="admin-phone-help">
                      Enter your 10-digit mobile number without the leading 0, for example 9171234567. The +63 country code is added when saved.
                    </small>
                  </label>
                  <div className="named-phone-section">
                    <div className="named-phone-heading">
                      <span>Named phone numbers</span>
                      <small>Save additional contacts with a label.</small>
                    </div>
                    {adminProfileDraft.namedPhoneNumbers.length > 0 && (
                      <div className="named-phone-list">
                        {adminProfileDraft.namedPhoneNumbers.map((item) => (
                          <div className="named-phone-item" key={item.id}>
                            {editingNamedPhoneId === item.id ? (
                              <div className="named-phone-edit-fields">
                                <input
                                  type="text"
                                  maxLength={60}
                                  aria-label={`Edit contact name for ${item.name}`}
                                  value={namedPhoneDraft.name}
                                  onChange={(event) => setNamedPhoneDraft((current) => ({
                                    ...current,
                                    name: event.target.value
                                  }))}
                                />
                                <div className="admin-phone-input">
                                  <span aria-hidden="true">+63</span>
                                  <input
                                    type="tel"
                                    inputMode="numeric"
                                    maxLength={10}
                                    aria-label={`Edit phone number for ${item.name}`}
                                    value={namedPhoneDraft.phoneNumber}
                                    onChange={(event) => setNamedPhoneDraft((current) => ({
                                      ...current,
                                      phoneNumber: normalizePhilippineMobileNumber(event.target.value)
                                    }))}
                                  />
                                </div>
                              </div>
                            ) : (
                              <div>
                                <strong>{item.name}</strong>
                                <small>+63 {item.phoneNumber}</small>
                              </div>
                            )}
                            <div className="named-phone-actions">
                              {editingNamedPhoneId === item.id ? (
                                <>
                                  <button
                                    type="button"
                                    onClick={async () => {
                                      const name = namedPhoneDraft.name.trim();
                                      const phoneNumber = namedPhoneDraft.phoneNumber.trim();
                                      if (!name) {
                                        setAdminProfileError('Enter a name for the phone number.');
                                        return;
                                      }
                                      if (!/^9\d{9}$/.test(phoneNumber)) {
                                        setAdminProfileError('Enter a 10-digit phone number for the named contact.');
                                        return;
                                      }
                                      setAdminProfileDraft((current) => ({
                                        ...current,
                                        namedPhoneNumbers: current.namedPhoneNumbers.map((phone) => (
                                          phone.id === item.id ? { ...phone, name, phoneNumber } : phone
                                        ))
                                      }));
                                      try {
                                        await persistNamedPhoneNumbers(
                                          adminProfileDraft.namedPhoneNumbers.map((phone) => (
                                            phone.id === item.id ? { ...phone, name, phoneNumber } : phone
                                          )),
                                          'Named phone number updated.'
                                        );
                                      } catch (error) {
                                        setAdminProfileError(error.message);
                                      }
                                      setEditingNamedPhoneId(null);
                                      setNamedPhoneDraft({ name: '', phoneNumber: '' });
                                    }}
                                  >
                                    Save
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setEditingNamedPhoneId(null);
                                      setNamedPhoneDraft({ name: '', phoneNumber: '' });
                                      setAdminProfileError('');
                                    }}
                                  >
                                    Cancel
                                  </button>
                                </>
                              ) : (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setEditingNamedPhoneId(item.id);
                                      setNamedPhoneDraft({ name: item.name, phoneNumber: item.phoneNumber });
                                      setAdminProfileError('');
                                    }}
                                  >
                                    Edit
                                  </button>
                                  <button
                                    type="button"
                                    onClick={async () => {
                                      const nextNumbers = adminProfileDraft.namedPhoneNumbers
                                        .filter((phone) => phone.id !== item.id);
                                      setAdminProfileDraft((current) => ({
                                        ...current,
                                        namedPhoneNumbers: nextNumbers
                                      }));
                                      try {
                                        await persistNamedPhoneNumbers(nextNumbers, 'Named phone number deleted.');
                                      } catch (error) {
                                        setAdminProfileError(error.message);
                                      }
                                    }}
                                    aria-label={`Remove ${item.name} phone number`}
                                  >
                                    Delete
                                  </button>
                                </>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                    <div className="named-phone-form">
                      <label>
                        Contact name
                        <input
                          type="text"
                          maxLength={60}
                          placeholder="e.g. Station hotline"
                          value={namedPhoneDraft.name}
                          onChange={(event) => setNamedPhoneDraft((current) => ({
                            ...current,
                            name: event.target.value
                          }))}
                        />
                      </label>
                      <label>
                        Phone number
                        <div className="admin-phone-input">
                          <span aria-hidden="true">+63</span>
                          <input
                            type="tel"
                            inputMode="numeric"
                            pattern="9[0-9]{9}"
                            maxLength={10}
                            aria-label="10-digit mobile number for named contact"
                            value={namedPhoneDraft.phoneNumber}
                            onChange={(event) => setNamedPhoneDraft((current) => ({
                              ...current,
                              phoneNumber: normalizePhilippineMobileNumber(event.target.value)
                            }))}
                          />
                        </div>
                      </label>
                      <button
                        type="button"
                        className="secondary-btn named-phone-add"
                        onClick={async () => {
                          const name = namedPhoneDraft.name.trim();
                          const phoneNumber = namedPhoneDraft.phoneNumber.trim();
                          if (!name) {
                            setAdminProfileError('Enter a name for the new phone number.');
                            return;
                          }
                          if (!/^9\d{9}$/.test(phoneNumber)) {
                            setAdminProfileError('Enter a 10-digit mobile number for the named contact.');
                            return;
                          }
                          const nextNumbers = [
                            ...adminProfileDraft.namedPhoneNumbers,
                            {
                              id: globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random()}`,
                              name,
                              phoneNumber
                            }
                          ];
                          setAdminProfileDraft((current) => ({
                            ...current,
                            namedPhoneNumbers: nextNumbers
                          }));
                          try {
                            await persistNamedPhoneNumbers(nextNumbers, 'Named phone number added.');
                          } catch (error) {
                            setAdminProfileError(error.message);
                          }
                          setNamedPhoneDraft({ name: '', phoneNumber: '' });
                        }}
                      >
                        Add phone number
                      </button>
                    </div>
                  </div>
                  {adminProfileError && <p className="form-message error-message" role="alert">{adminProfileError}</p>}
                  {adminProfileSuccess && <p className="form-message success-message" role="status">{adminProfileSuccess}</p>}
                  <div className="modal-actions">
                    <button type="submit" className="primary-btn admin-btn" disabled={adminProfileBusy}>
                      {adminProfileBusy ? 'Saving…' : 'Save profile'}
                    </button>
                  </div>
                </form>
              </div>

              <div className="profile-settings-section">
                <h3>Change password</h3>
                <form className="app-form" onSubmit={handleChangeAdminPassword}>
                  <label>
                    Current password
                    <input
                      type="password"
                      autoComplete="current-password"
                      value={adminPasswordDraft.currentPassword}
                      onChange={(event) => setAdminPasswordDraft({ ...adminPasswordDraft, currentPassword: event.target.value })}
                      required
                    />
                  </label>
                  <label>
                    New password
                    <input
                      type="password"
                      autoComplete="new-password"
                      minLength={8}
                      maxLength={72}
                      pattern={passwordInputPattern}
                      title="Use 8 to 72 characters, including at least one letter, one number, and one special character."
                      value={adminPasswordDraft.newPassword}
                      onChange={(event) => setAdminPasswordDraft({ ...adminPasswordDraft, newPassword: event.target.value })}
                      required
                    />
                    <PasswordStrengthIndicator password={adminPasswordDraft.newPassword} />
                  </label>
                  <label>
                    Confirm new password
                    <input
                      type="password"
                      autoComplete="new-password"
                      minLength={8}
                      maxLength={72}
                      pattern={passwordInputPattern}
                      title="Use 8 to 72 characters, including at least one letter, one number, and one special character."
                      value={adminPasswordDraft.confirmPassword}
                      onChange={(event) => setAdminPasswordDraft({ ...adminPasswordDraft, confirmPassword: event.target.value })}
                      required
                    />
                  </label>
                  {adminPasswordError && <p className="form-message error-message" role="alert">{adminPasswordError}</p>}
                  {adminPasswordSuccess && <p className="form-message success-message" role="status">{adminPasswordSuccess}</p>}
                  <div className="modal-actions">
                    <button type="submit" className="primary-btn admin-btn" disabled={adminPasswordBusy}>
                      {adminPasswordBusy ? 'Updating…' : 'Change password'}
                    </button>
                  </div>
                </form>
              </div>
            </section>
          </div>
        )}
      </>
    );
  };

  const isOperationsWorkspace = !userData.authRequired
    && ['admin', 'driver', 'guard'].includes(userData.profile?.role);
  const isUserWorkspace = !userData.authRequired && userData.profile?.role === 'user';
  return (
    <div className={`page-shell${userData.authRequired ? ' auth-shell' : ''}${isOperationsWorkspace ? ' admin-page-shell' : ''}${userData.profile?.role === 'admin' && isAdminDarkMode ? ' admin-dark-mode' : ''}${isUserWorkspace ? ' user-portal-shell' : ''}`}>
      {userData.authRequired && authMode === 'login' && authError && (
        <div className="auth-error-toast" role="alert" aria-live="assertive" aria-atomic="true">
          <span>{authError}</span>
          <button
            type="button"
            aria-label="Dismiss sign-in error"
            onClick={() => setAuthError('')}
          >
            <X size={16} aria-hidden="true" />
          </button>
        </div>
      )}
      {userData.profile?.role === 'admin' && accountCreatedNotice && (
        <div className="admin-account-success-toast" role="status" aria-live="polite" aria-atomic="true">
          <Check size={18} aria-hidden="true" />
          <span className="admin-account-success-copy">
            <strong>Account created successfully</strong>
            <span>{accountCreatedNotice}</span>
          </span>
          <button
            type="button"
            aria-label="Dismiss account created notification"
            onClick={() => setAccountCreatedNotice('')}
          >
            Dismiss
          </button>
        </div>
      )}
      {!userData.authRequired && !isOperationsWorkspace && !isUserWorkspace && <div className="supabase-banner">{dbStatus}</div>}
      {userData.authRequired
        ? renderAuthView()
        : userData.profile?.role === 'admin'
          ? renderAdminView()
          : userData.profile?.role === 'driver'
            ? renderDriverView()
            : userData.profile?.role === 'guard'
              ? renderGuardView()
              : renderUserView()}
    </div>
  );
}

export default App;
