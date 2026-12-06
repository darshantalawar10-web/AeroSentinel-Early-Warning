import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { ACTIVE_API_MODE, apiClient } from '@/src/services/apiClient';
import {
  UNAUTHORIZED_EVENT,
  apiProvider,
  clearStoredSession,
  getStoredToken,
  getStoredUser,
} from '@/src/services/apiProvider';
import type {
  AcknowledgePayload,
  AirportCode,
  AirportHub,
  AlertNotification,
  AnalyticsDataset,
  AuthUser,
  DateRangeWindow,
  Flight,
  Gate,
  GateReassignmentPayload,
  LiveTelemetryResponse,
  LiveWeatherProviderStatus,
  RiskEvent,
  WeatherObservation,
} from '@/src/services/models';
import { createAeroSocket, type AeroClientSocket } from '@/src/services/socketClient';
import {
  selectOperationalDataset,
  type OperationalDataMode,
} from '@/src/services/dataMode';
import {
  DEFAULT_DASHBOARD_DATE,
  DEFAULT_DASHBOARD_WINDOW,
} from '@/src/utils/dashboardDateFilters';
import { preserveLastSuccessfulFetchTimestamp } from '@/src/utils/telemetryStatus';

export interface OperatorProfile {
  name: string;
  role: string;
  desk: string;
  avatarUrl: string;
}

interface AeroStoreContextValue {
  apiMode: 'mock' | 'api';
  dataMode: OperationalDataMode;
  setDataMode: (mode: OperationalDataMode) => void;
  selectedAirport: AirportCode;
  setSelectedAirport: (airport: AirportCode) => void;
  selectedDate: string;
  setSelectedDate: (date: string) => void;
  dateRangeWindow: DateRangeWindow;
  setDateRangeWindow: (window: DateRangeWindow) => void;
  theme: 'dark' | 'light';
  toggleTheme: () => void;
  setTheme: (theme: 'dark' | 'light') => void;
  sidebarCollapsed: boolean;
  setSidebarCollapsed: (collapsed: boolean) => void;
  operator: OperatorProfile;
  authUser: AuthUser | null;
  authRequired: boolean;
  authError: string | null;
  login: (email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  socketStatus: 'disconnected' | 'connecting' | 'connected';
  airports: AirportHub[];
  airportsLoading: boolean;
  airportsError: string | null;
  flights: Flight[];
  gates: Gate[];
  risks: RiskEvent[];
  weather: WeatherObservation[];
  weatherLoading: boolean;
  weatherError: string | null;
  weatherMode: 'stored' | 'live';
  liveTelemetry: LiveTelemetryResponse | null;
  lastSuccessfulTelemetryFetchedAt: string | null;
  liveTelemetryLoading: boolean;
  liveTelemetryError: string | null;
  liveWeatherStatus: LiveWeatherProviderStatus | null;
  notifications: AlertNotification[];
  analytics: AnalyticsDataset | null;
  loading: boolean;
  error: string | null;
  unreadNotificationsCount: number;
  refreshAll: () => Promise<void>;
  refreshWeather: (live?: boolean) => Promise<void>;
  acknowledgeAlert: (id: string, note?: string, resolve?: boolean) => Promise<void>;
  acknowledgeRisk: (payload: Omit<AcknowledgePayload, 'operator'>) => Promise<void>;
  proposeGateAssignment: (payload: Omit<GateReassignmentPayload, 'operator'>) => Promise<void>;
  resetSimulatedData: () => Promise<void>;
}

const AeroStoreContext = createContext<AeroStoreContextValue | undefined>(undefined);
const AIRPORTS_AUTH_REQUIRED_MESSAGE = 'Sign in to load airport options.';

const DEFAULT_OPERATOR: OperatorProfile = {
  name: 'Daniel Vance',
  role: 'Senior Network Operations Director',
  desk: 'Global Dispatch Center · Desk 04',
  avatarUrl: '/src/assets/images/avatar_ops_director_1796036115275.jpg',
};

export const AeroStoreProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [dataMode, setDataModeState] = useState<OperationalDataMode>('demo');
  const [selectedAirport, setSelectedAirport] = useState<AirportCode>('ALL');
  const [selectedDate, setSelectedDate] = useState<string>(DEFAULT_DASHBOARD_DATE);
  const [dateRangeWindow, setDateRangeWindow] =
    useState<DateRangeWindow>(DEFAULT_DASHBOARD_WINDOW);
  const [theme, setThemeState] = useState<'dark' | 'light'>('dark');
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(false);

  const [authUser, setAuthUser] = useState<AuthUser | null>(() =>
    ACTIVE_API_MODE === 'api' ? getStoredUser() : null
  );
  const [authRequired, setAuthRequired] = useState<boolean>(
    () => ACTIVE_API_MODE === 'api' && !getStoredToken()
  );
  const [authError, setAuthError] = useState<string | null>(null);
  const [socketStatus, setSocketStatus] = useState<'disconnected' | 'connecting' | 'connected'>(
    'disconnected'
  );

  const [airports, setAirports] = useState<AirportHub[]>([]);
  const [airportsLoading, setAirportsLoading] = useState<boolean>(
    () => !(ACTIVE_API_MODE === 'api' && !getStoredToken())
  );
  const [airportsError, setAirportsError] = useState<string | null>(() =>
    ACTIVE_API_MODE === 'api' && !getStoredToken() ? AIRPORTS_AUTH_REQUIRED_MESSAGE : null
  );
  const [flights, setFlights] = useState<Flight[]>([]);
  const [gates, setGates] = useState<Gate[]>([]);
  const [risks, setRisks] = useState<RiskEvent[]>([]);
  const [weather, setWeather] = useState<WeatherObservation[]>([]);
  const [weatherLoading, setWeatherLoading] = useState(false);
  const [weatherError, setWeatherError] = useState<string | null>(null);
  const [weatherMode, setWeatherMode] = useState<'stored' | 'live'>('stored');
  const [liveTelemetry, setLiveTelemetry] = useState<LiveTelemetryResponse | null>(null);
  const [lastSuccessfulTelemetryFetchedAt, setLastSuccessfulTelemetryFetchedAt] =
    useState<string | null>(null);
  const [liveTelemetryLoading, setLiveTelemetryLoading] = useState(false);
  const [liveTelemetryError, setLiveTelemetryError] = useState<string | null>(null);
  const [liveWeatherStatus, setLiveWeatherStatus] =
    useState<LiveWeatherProviderStatus | null>(null);
  const [notifications, setNotifications] = useState<AlertNotification[]>([]);
  const [analytics, setAnalytics] = useState<AnalyticsDataset | null>(null);
  const [loading, setLoading] = useState<boolean>(
    () => !(ACTIVE_API_MODE === 'api' && !getStoredToken())
  );
  const [error, setError] = useState<string | null>(null);

  const socketRef = useRef<AeroClientSocket | null>(null);
  const refreshGenerationRef = useRef(0);
  const weatherRequestGenerationRef = useRef(0);
  const dataModeRef = useRef(dataMode);
  dataModeRef.current = dataMode;
  const selectedAirportRef = useRef<AirportCode>(selectedAirport);
  selectedAirportRef.current = selectedAirport;
  const flightsAirportRef = useRef<AirportCode>(selectedAirport);
  const gatesAirportRef = useRef<AirportCode>(selectedAirport);
  const weatherAirportRef = useRef<AirportCode>(selectedAirport);
  const notificationsAirportRef = useRef<AirportCode>(selectedAirport);

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [theme]);

  const setTheme = useCallback((next: 'dark' | 'light') => {
    setThemeState(next);
  }, []);

  const toggleTheme = useCallback(() => {
    setThemeState((prev) => (prev === 'dark' ? 'light' : 'dark'));
  }, []);

  const setDataMode = useCallback(
    (mode: OperationalDataMode) => {
      if (mode === dataMode) return;
      refreshGenerationRef.current += 1;
      weatherRequestGenerationRef.current += 1;
      setFlights([]);
      setGates([]);
      setRisks([]);
      setWeather([]);
      setNotifications([]);
      setAnalytics(null);
      setError(null);
      setWeatherError(null);
      setWeatherLoading(false);
      setLiveTelemetry(null);
      setLiveTelemetryError(null);
      setLiveTelemetryLoading(false);
      setLiveWeatherStatus(null);
      setLoading(true);
      if (mode === 'live' && socketRef.current) {
        socketRef.current.disconnect();
        socketRef.current = null;
        setSocketStatus('disconnected');
      }
      setDataModeState(mode);
    },
    [dataMode]
  );

  const operator: OperatorProfile = useMemo(() => {
    if (ACTIVE_API_MODE === 'api' && authUser) {
      return {
        name: authUser.name,
        role:
          authUser.role === 'administrator'
            ? 'Operations Control Administrator'
            : 'Operations Desk Coordinator',
        desk: authUser.desk,
        avatarUrl: authUser.avatarUrl || DEFAULT_OPERATOR.avatarUrl,
      };
    }
    return DEFAULT_OPERATOR;
  }, [authUser]);

  const refreshAll = useCallback(async () => {
    const generation = ++refreshGenerationRef.current;
    weatherRequestGenerationRef.current += 1;
    if (dataMode === 'live') {
      const unavailable = (message: string): LiveTelemetryResponse => ({
        status: 'unavailable',
        source: 'OpenSky Network',
        fetchedAt: null,
        records: [],
        message,
      });

      setLoading(true);
      setError(null);
      setWeatherError(null);
      setWeatherLoading(false);
      setWeatherMode('stored');
      setLiveWeatherStatus(null);
      setFlights([]);
      setGates([]);
      setRisks([]);
      setWeather([]);
      setNotifications([]);
      setAnalytics(null);
      setLiveTelemetry(null);
      setLiveTelemetryError(null);
      setLiveTelemetryLoading(true);

      if (ACTIVE_API_MODE !== 'api') {
        setLiveTelemetry(unavailable('Live provider access is not available in Mock JSON mode.'));
        setLiveTelemetryError('Configure API mode and sign in to request OpenSky telemetry.');
        setAirportsLoading(false);
        setLiveTelemetryLoading(false);
        setLoading(false);
        return;
      }

      if (!getStoredToken()) {
        setAuthRequired(true);
        setAirportsError(AIRPORTS_AUTH_REQUIRED_MESSAGE);
        setLiveTelemetry(unavailable('Sign in to request OpenSky telemetry.'));
        setLiveTelemetryError('Authentication is required for the live provider request.');
        setAirportsLoading(false);
        setLiveTelemetryLoading(false);
        setLoading(false);
        return;
      }

      setAirportsLoading(true);
      setAirportsError(null);
      void apiProvider
        .getAirports()
        .then((response) => {
          if (generation === refreshGenerationRef.current) setAirports(response);
        })
        .catch((err: unknown) => {
          if (generation === refreshGenerationRef.current) {
            setAirports([]);
            setAirportsError(
              err instanceof Error ? err.message : 'Unable to load airport options.'
            );
          }
        })
        .finally(() => {
          if (generation === refreshGenerationRef.current) setAirportsLoading(false);
        });

      try {
        const telemetry = await apiProvider.getLiveTelemetry();
        if (generation !== refreshGenerationRef.current) return;
        setLiveTelemetry(telemetry);
        setLastSuccessfulTelemetryFetchedAt((previousTimestamp) =>
          preserveLastSuccessfulFetchTimestamp(previousTimestamp, telemetry.fetchedAt)
        );
        setLiveTelemetryError(telemetry.status === 'unavailable' ? telemetry.message ?? null : null);
      } catch (err) {
        if (generation !== refreshGenerationRef.current) return;
        const message =
          err instanceof Error ? err.message : 'OpenSky telemetry request failed.';
        setLiveTelemetry(unavailable(message));
        setLiveTelemetryError(message);
      } finally {
        if (generation === refreshGenerationRef.current) {
          setLiveTelemetryLoading(false);
          setLoading(false);
        }
      }
      return;
    }

    setLiveTelemetry(null);
    setLiveTelemetryError(null);
    setLiveTelemetryLoading(false);
    setLiveWeatherStatus(null);

    if (ACTIVE_API_MODE === 'api' && !getStoredToken()) {
      setAuthRequired(true);
      setLoading(false);
      setAirportsLoading(false);
      setAirportsError(AIRPORTS_AUTH_REQUIRED_MESSAGE);
      return;
    }

    setLoading(true);
    setError(null);
    setWeatherError(null);
    setWeatherMode('stored');
    setWeatherLoading(true);
    setAirportsLoading(true);
    setAirportsError(null);

    const airportsRequest = apiClient
      .getAirports()
      .then((response) => {
        if (generation === refreshGenerationRef.current) setAirports(response);
      })
      .catch((err: unknown) => {
        if (generation !== refreshGenerationRef.current) return;
        setAirports([]);
        setAirportsError(
          err instanceof Error ? err.message : 'Unable to load airport options.'
        );
      })
      .finally(() => setAirportsLoading(false));
    const analyticsRequest =
      ACTIVE_API_MODE === 'api'
        ? apiProvider.getAnalytics(selectedAirport)
        : apiClient.getAnalytics();

    try {
      const [
        flightsRes,
        gatesRes,
        risksRes,
        weatherRes,
        notificationsRes,
        analyticsRes,
      ] = await Promise.all([
        apiClient.getFlights(selectedAirport),
        apiClient.getGates(selectedAirport),
        apiClient.getRisks(selectedAirport),
        apiClient.getWeather(selectedAirport),
        apiClient.getNotifications(selectedAirport),
        analyticsRequest,
      ]);

      await airportsRequest;
      if (generation !== refreshGenerationRef.current) return;
      const dataset = selectOperationalDataset(dataMode, {
        flights: flightsRes,
        gates: gatesRes,
        risks: risksRes,
        weather: weatherRes,
        notifications: notificationsRes,
        analytics: analyticsRes,
      });
      setFlights(dataset.flights);
      setGates(dataset.gates);
      setRisks(dataset.risks);
      setWeather(dataset.weather);
      setNotifications(dataset.notifications);
      setAnalytics(dataset.analytics);
    } catch (err) {
      if (generation === refreshGenerationRef.current) {
        setError(err instanceof Error ? err.message : 'Unable to load operational telemetry data.');
      }
    } finally {
      if (generation === refreshGenerationRef.current) {
        setWeatherLoading(false);
        setLoading(false);
      }
    }
  }, [dataMode, selectedAirport]);

  const refreshWeather = useCallback(
    async (live = false) => {
      const requestGeneration = ++weatherRequestGenerationRef.current;
      const requestMode = dataMode;
      const requestedAt = new Date().toISOString();
      if (live) {
        setLiveWeatherStatus({
          status: 'retrieving',
          source: 'Open-Meteo',
          fetchedAt: requestedAt,
        });
      }
      if (dataMode === 'live' && !live) {
        setWeather([]);
        setWeatherError('Stored weather is excluded in Live Data mode.');
        return;
      }
      if (live && ACTIVE_API_MODE !== 'api') {
        const message = 'Live Open-Meteo weather requires authenticated API mode.';
        setWeatherError(message);
        setLiveWeatherStatus({
          status: 'unavailable',
          source: 'Open-Meteo',
          fetchedAt: requestedAt,
          message,
        });
        return;
      }
      if (ACTIVE_API_MODE === 'api' && !getStoredToken()) {
        setAuthRequired(true);
        const message = 'Sign in to request Open-Meteo weather.';
        setWeatherError(message);
        if (live) {
          setLiveWeatherStatus({
            status: 'unavailable',
            source: 'Open-Meteo',
            fetchedAt: requestedAt,
            message,
          });
        }
        return;
      }

      setWeatherLoading(true);
      setWeatherError(null);
      try {
        const observations =
          live && ACTIVE_API_MODE === 'api'
            ? await apiProvider.getWeather(selectedAirport, { live: true })
            : await apiClient.getWeather(selectedAirport);
        if (
          requestGeneration !== weatherRequestGenerationRef.current ||
          requestMode !== dataModeRef.current
        ) {
          return;
        }
        const visibleObservations =
          dataMode === 'live'
            ? observations.filter(
                (observation) =>
                  observation.provenance === 'open-meteo' ||
                  observation.provenance === 'open-meteo-cache'
              )
            : observations;
        setWeather(visibleObservations);
        setWeatherMode(live ? 'live' : 'stored');
        if (live) {
          const providerObservations = visibleObservations.filter(
            (observation) =>
              observation.provenance === 'open-meteo' ||
              observation.provenance === 'open-meteo-cache'
          );
          const hasLiveResponse = providerObservations.some(
            (observation) => observation.provenance === 'open-meteo'
          );
          setLiveWeatherStatus({
            status:
              providerObservations.length === 0
                ? 'empty'
                : hasLiveResponse
                  ? 'live'
                  : 'cached',
            source: 'Open-Meteo',
            fetchedAt:
              providerObservations.find((observation) => observation.fetchedAt)?.fetchedAt ??
              requestedAt,
          });
        }
        if (dataMode === 'live' && visibleObservations.length === 0) {
          setWeatherError('Open-Meteo returned no live or cached provider observations.');
        }
      } catch (err) {
        if (
          requestGeneration !== weatherRequestGenerationRef.current ||
          requestMode !== dataModeRef.current
        ) {
          return;
        }
        const message =
          err instanceof Error ? err.message : 'Unable to refresh weather data.';
        setWeatherError(message);
        if (live) {
          setLiveWeatherStatus({
            status: 'unavailable',
            source: 'Open-Meteo',
            fetchedAt: requestedAt,
            message,
          });
        }
      } finally {
        if (requestGeneration === weatherRequestGenerationRef.current) {
          setWeatherLoading(false);
        }
      }
    },
    [dataMode, selectedAirport]
  );

  useEffect(() => {
    if (flightsAirportRef.current !== selectedAirport) {
      flightsAirportRef.current = selectedAirport;
      setFlights([]);
    }
    if (gatesAirportRef.current !== selectedAirport) {
      gatesAirportRef.current = selectedAirport;
      setGates([]);
    }
    if (weatherAirportRef.current !== selectedAirport) {
      weatherAirportRef.current = selectedAirport;
      setWeather([]);
    }
    if (notificationsAirportRef.current !== selectedAirport) {
      notificationsAirportRef.current = selectedAirport;
      setNotifications([]);
    }
    void refreshAll();
  }, [refreshAll, selectedAirport]);

  // Listen for 401 unauthorized events from apiProvider
  useEffect(() => {
    if (ACTIVE_API_MODE !== 'api') return;

    const handleUnauthorized = () => {
      setAuthUser(null);
      setAuthRequired(true);
      setAirports([]);
      setAirportsLoading(false);
      setAirportsError(AIRPORTS_AUTH_REQUIRED_MESSAGE);
      setSocketStatus('disconnected');
      if (socketRef.current) {
        socketRef.current.disconnect();
        socketRef.current = null;
      }
    };

    window.addEventListener(UNAUTHORIZED_EVENT, handleUnauthorized);
    return () => window.removeEventListener(UNAUTHORIZED_EVENT, handleUnauthorized);
  }, []);

  // Manage Socket.IO connection in API mode when authenticated
  useEffect(() => {
    if (ACTIVE_API_MODE !== 'api' || authRequired || dataMode === 'live') {
      if (socketRef.current) {
        socketRef.current.disconnect();
        socketRef.current = null;
      }
      setSocketStatus('disconnected');
      return;
    }

    const token = getStoredToken();
    if (!token) {
      setAuthRequired(true);
      return;
    }

    setSocketStatus('connecting');
    const socket = createAeroSocket(token);
    socketRef.current = socket;

    socket.on('connect', () => {
      setSocketStatus('connected');
      socket.emit('room:subscribe', { airport: selectedAirportRef.current });
    });

    socket.on('disconnect', () => {
      setSocketStatus('disconnected');
    });

    socket.on('connect_error', (err) => {
      setSocketStatus('disconnected');
      if (err.message.includes('UNAUTHORIZED')) {
        clearStoredSession();
        setAuthUser(null);
        setAuthRequired(true);
      }
    });

    socket.on('risk:new-alert', ({ alert }) => {
      const scope = selectedAirportRef.current;
      if (scope !== 'ALL' && alert.airport !== scope) return;
      setNotifications((prev) => {
        if (prev.some((n) => n.id === alert.id)) return prev;
        return [alert, ...prev];
      });
    });

    socket.on('risk:updated', ({ risk }) => {
      setRisks((prev) =>
        prev.map((item) =>
          item.id === risk.id
            ? {
                ...item,
                score: risk.score,
                probability: risk.probability,
                severity: risk.severity,
                status: risk.status,
              }
            : item
        )
      );
    });

    socket.on('risk:acknowledged', (payload) => {
      setRisks((prev) =>
        prev.map((item) => {
          if (item.id !== payload.id) return item;
          const nextTrail =
            payload.auditEntry &&
            !item.auditTrail.some((entry) => entry.id === payload.auditEntry?.id)
              ? [...item.auditTrail, payload.auditEntry]
              : item.auditTrail;
          return {
            ...item,
            status: payload.status,
            acknowledgedBy: payload.acknowledgedBy,
            acknowledgedAt: payload.acknowledgedAt,
            auditTrail: nextTrail,
          };
        })
      );

      setNotifications((prev) =>
        prev.map((n) =>
          n.id === payload.id || n.linkedRiskId === payload.id
            ? {
                ...n,
                acknowledgedBy: payload.acknowledgedBy,
                acknowledgedAt: payload.acknowledgedAt,
              }
            : n
        )
      );
    });

    socket.on('flight:status-updated', ({ flight }) => {
      setFlights((prev) =>
        prev.map((f) =>
          f.id === flight.id
            ? {
                ...f,
                status: flight.status,
                delayMinutes: flight.delayMinutes,
                estimatedArrival: flight.estimatedArrival,
              }
            : f
        )
      );
    });

    socket.on('flight:delay-predicted', (payload) => {
      setFlights((prev) =>
        prev.map((f) =>
          f.id === payload.flightId
            ? {
                ...f,
                delayMinutes: payload.delayMinutes,
                status: payload.delayMinutes >= 15 && f.status !== 'diverted' ? 'delayed' : f.status,
                ...(payload.estimatedArrival ? { estimatedArrival: payload.estimatedArrival } : {}),
              }
            : f
        )
      );
    });

    socket.on('gate:status-updated', ({ gate }) => {
      setGates((prev) =>
        prev.map((g) =>
          g.id === gate.id
            ? {
                ...g,
                status: gate.status,
                hasConflict: gate.hasConflict,
                assignedFlightId: gate.assignedFlightId,
              }
            : g
        )
      );
    });

    socket.on('gate:conflict-detected', ({ gate, conflictReason }) => {
      setGates((prev) =>
        prev.map((g) =>
          g.id === gate.id
            ? {
                ...g,
                status: gate.status,
                hasConflict: gate.hasConflict,
                conflictReason,
              }
            : g
        )
      );
    });

    socket.on('weather:warning', ({ observation }) => {
      setWeather((prev) =>
        prev.map((w) =>
          w.id === observation.id
            ? {
                ...w,
                advisoryLevel: observation.advisoryLevel,
                conditions: observation.conditions,
              }
            : w
        )
      );
    });

    return () => {
      socket.disconnect();
      socketRef.current = null;
      setSocketStatus('disconnected');
    };
  }, [authRequired, dataMode]);

  // Re-subscribe room whenever airport scope changes
  useEffect(() => {
    if (ACTIVE_API_MODE === 'api' && dataMode !== 'live' && socketRef.current?.connected) {
      socketRef.current.emit('room:subscribe', { airport: selectedAirport });
    }
  }, [dataMode, selectedAirport]);

  const login = useCallback(
    async (email: string, password: string) => {
      if (ACTIVE_API_MODE !== 'api') return;
      setAuthError(null);
      try {
        const session = await apiProvider.login(email, password);
        setAuthUser(session.user);
        setAuthRequired(false);
        await refreshAll();
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Unable to sign in.';
        setAuthError(msg);
        throw err;
      }
    },
    [refreshAll]
  );

  const logout = useCallback(async () => {
    if (ACTIVE_API_MODE !== 'api') return;
    await apiProvider.logout();
    setAuthUser(null);
    setAuthRequired(true);
    setAirports([]);
    setAirportsLoading(false);
    setAirportsError(AIRPORTS_AUTH_REQUIRED_MESSAGE);
    setFlights([]);
    setGates([]);
    setRisks([]);
    setWeather([]);
    setNotifications([]);
    setAnalytics(null);
    setLiveTelemetry(
      dataMode === 'live'
        ? {
            status: 'unavailable',
            source: 'OpenSky Network',
            fetchedAt: null,
            records: [],
            message: 'Sign in to request OpenSky telemetry.',
          }
        : null
    );
    setLiveTelemetryError(dataMode === 'live' ? 'Authentication is required for live telemetry.' : null);
    setLiveWeatherStatus(null);
    if (socketRef.current) {
      socketRef.current.disconnect();
      socketRef.current = null;
    }
    setSocketStatus('disconnected');
  }, [dataMode]);

  const acknowledgeAlert = useCallback(
    async (id: string, note?: string, resolve?: boolean) => {
      await apiClient.acknowledgeAlert({
        id,
        operator: `${operator.name} (Ops Lead)`,
        note,
        resolve,
      });
      await refreshAll();
    },
    [operator.name, refreshAll]
  );

  const acknowledgeRisk = useCallback(
    async (payload: Omit<AcknowledgePayload, 'operator'>) => {
      await apiClient.acknowledgeRisk({
        ...payload,
        operator: `${operator.name} (Ops Lead)`,
      });
      await refreshAll();
    },
    [operator.name, refreshAll]
  );

  const proposeGateAssignment = useCallback(
    async (payload: Omit<GateReassignmentPayload, 'operator'>) => {
      await apiClient.proposeGateAssignment({
        ...payload,
        operator: `${operator.name} (Ops Lead)`,
      });
      await refreshAll();
    },
    [operator.name, refreshAll]
  );

  const resetSimulatedData = useCallback(async () => {
    apiClient.resetStore();
    await refreshAll();
  }, [refreshAll]);

  const unreadNotificationsCount = useMemo(
    () => notifications.filter((n) => !n.acknowledgedAt).length,
    [notifications]
  );

  const value: AeroStoreContextValue = {
    apiMode: ACTIVE_API_MODE,
    dataMode,
    setDataMode,
    selectedAirport,
    setSelectedAirport,
    selectedDate,
    setSelectedDate,
    dateRangeWindow,
    setDateRangeWindow,
    theme,
    toggleTheme,
    setTheme,
    sidebarCollapsed,
    setSidebarCollapsed,
    operator,
    authUser,
    authRequired,
    authError,
    login,
    logout,
    socketStatus,
    airports,
    airportsLoading,
    airportsError,
    flights,
    gates,
    risks,
    weather,
    weatherLoading,
    weatherError,
    weatherMode,
    liveTelemetry,
    lastSuccessfulTelemetryFetchedAt,
    liveTelemetryLoading,
    liveTelemetryError,
    liveWeatherStatus,
    notifications,
    analytics,
    loading,
    error,
    unreadNotificationsCount,
    refreshAll,
    refreshWeather,
    acknowledgeAlert,
    acknowledgeRisk,
    proposeGateAssignment,
    resetSimulatedData,
  };

  return <AeroStoreContext.Provider value={value}>{children}</AeroStoreContext.Provider>;
};

export function useAeroStore(): AeroStoreContextValue {
  const ctx = useContext(AeroStoreContext);
  if (!ctx) {
    throw new Error('useAeroStore must be used inside AeroStoreProvider');
  }
  return ctx;
}
