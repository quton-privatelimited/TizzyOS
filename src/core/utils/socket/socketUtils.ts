// src/utils/socket/socketUtils.ts

import io, { Socket, ManagerOptions, SocketOptions } from 'socket.io-client';
import { TIZZYOS_API_BASE_URL } from '../../../api/connections/snippet/apiBaseUrl';
import { getToken } from '../../../api/connections/token/tokenSlice';
import {
  CONFIG,
  SOCKET_EVENTS,
} from '../../../api/constants/rideRequestConfig';

export enum SocketState {
  DISCONNECTED = 'disconnected',
  CONNECTING = 'connecting',
  CONNECTED = 'connected',
  AUTHENTICATING = 'authenticating',
  AUTHENTICATED = 'authenticated',
  REGISTERING = 'registering',
  READY = 'ready',
  ERROR = 'error',
}

class SocketService {
  private static instance: SocketService;
  private socket: Socket | null = null;
  private listeners: Map<string, Set<Function>> = new Map();
  private state: SocketState = SocketState.DISCONNECTED;
  private isConnected = false;
  private isRegistered = false;
  private reconnectAttempts = 0;
  private maxReconnectAttempts = CONFIG.SOCKET_RECONNECTION_ATTEMPTS;
  private heartbeatInterval: ReturnType<typeof setInterval> | null = null;

  private connectionPromise: Promise<string | null> | null = null;
  private connectionResolve: ((value: string | null) => void) | null = null;
  private connectionReject: ((reason: Error) => void) | null = null;
  private connectionTimeoutId: ReturnType<typeof setTimeout> | null = null;

  private authPromise: Promise<boolean> | null = null;
  private authResolve: ((value: boolean) => void) | null = null;
  private authReject: ((reason: Error) => void) | null = null;
  private authTimeoutId: ReturnType<typeof setTimeout> | null = null;
  private authRetryCount = 0;
  private maxAuthRetries = 5;

  private registrationPromise: Promise<boolean> | null = null;
  private registrationResolve: ((value: boolean) => void) | null = null;
  private registrationReject: ((reason: Error) => void) | null = null;
  private registrationTimeoutId: ReturnType<typeof setTimeout> | null = null;

  private processedRequests: Set<string> = new Set();
  private isProcessing = false;

  private constructor() {}

  static getInstance(): SocketService {
    if (!SocketService.instance) {
      SocketService.instance = new SocketService();
    }
    return SocketService.instance;
  }

  getState(): SocketState {
    return this.state;
  }

  async connect(): Promise<void> {
    if (this.socket?.connected) {
      this.state = SocketState.CONNECTED;
      this.isConnected = true;
      return;
    }

    if (this.socket && !this.socket.connected) {
      this.state = SocketState.CONNECTING;
      this.socket.connect();
      return;
    }

    this.state = SocketState.CONNECTING;

    try {
      const token = await getToken();
      if (!token) {
        this.state = SocketState.ERROR;
        throw new Error('No token available for socket connection');
      }

      const options: Partial<ManagerOptions & SocketOptions> = {
        transports: ['websocket'],
        reconnection: true,
        reconnectionAttempts: this.maxReconnectAttempts,
        reconnectionDelay: CONFIG.SOCKET_RECONNECTION_DELAY,
        timeout: CONFIG.SOCKET_TIMEOUT,
        auth: { token },
        autoConnect: false,
      };

      this.socket = io(TIZZYOS_API_BASE_URL, options);
      this.setupCoreListeners();
      this.socket.connect();
    } catch (error) {
      this.state = SocketState.ERROR;
      throw error;
    }
  }

  waitForConnection(
    timeout: number = CONFIG.SOCKET_TIMEOUT,
  ): Promise<string | null> {
    if (this.socket?.connected && this.socket.id) {
      this.state = SocketState.CONNECTED;
      this.isConnected = true;
      return Promise.resolve(this.socket.id);
    }

    if (this.connectionPromise) return this.connectionPromise;

    this.connectionPromise = new Promise((resolve, reject) => {
      this.connectionResolve = resolve;
      this.connectionReject = reject;

      if (this.connectionTimeoutId) clearTimeout(this.connectionTimeoutId);
      this.connectionTimeoutId = setTimeout(() => {
        this.settleConnection(null);
        this.state = SocketState.ERROR;
      }, timeout);
    });

    if (this.socket && !this.socket.connected) {
      this.socket.connect();
    } else if (!this.socket) {
      this.connect().catch(() => this.settleConnection(null));
    }

    return this.connectionPromise;
  }

  waitForAuthentication(
    timeout: number = CONFIG.SOCKET_TIMEOUT,
  ): Promise<boolean> {
    if (
      this.state === SocketState.AUTHENTICATED ||
      this.state === SocketState.READY
    ) {
      return Promise.resolve(true);
    }

    if (this.authPromise) return this.authPromise;

    this.authPromise = new Promise((resolve, reject) => {
      this.authResolve = resolve;
      this.authReject = reject;

      if (this.authTimeoutId) clearTimeout(this.authTimeoutId);
      this.authTimeoutId = setTimeout(() => {
        this.settleAuth(false, new Error('Authentication timed out'));
        this.state = SocketState.ERROR;
      }, timeout);
    });

    if (!this.isConnected) {
      this.waitForConnection(timeout)
        .then((socketId) => {
          if (!socketId) {
            this.settleAuth(false, new Error('Connection failed'));
            return;
          }
          if (
            this.state !== SocketState.AUTHENTICATED &&
            this.state !== SocketState.READY
          ) {
            void this.authenticate();
          }
        })
        .catch((err) => this.settleAuth(false, err as Error));
    } else {
      void this.authenticate();
    }

    return this.authPromise;
  }

  waitForRegistration(
    timeout: number = CONFIG.SOCKET_TIMEOUT,
  ): Promise<boolean> {
    if (this.state === SocketState.READY || this.isRegistered) {
      return Promise.resolve(true);
    }

    if (this.registrationPromise) return this.registrationPromise;

    this.registrationPromise = new Promise((resolve, reject) => {
      this.registrationResolve = resolve;
      this.registrationReject = reject;

      if (this.registrationTimeoutId)
        clearTimeout(this.registrationTimeoutId);
      this.registrationTimeoutId = setTimeout(() => {
        this.settleRegistration(false);
      }, timeout);
    });

    if (this.state === SocketState.AUTHENTICATED) {
      void this.registerDriver();
    } else {
      void this.waitForAuthentication(timeout).then((ok) => {
        if (!ok) {
          this.settleRegistration(false);
          return;
        }
        void this.registerDriver();
      });
    }

    return this.registrationPromise;
  }

  async waitForReady(timeout: number = CONFIG.SOCKET_TIMEOUT): Promise<{
    socketId: string | null;
    authenticated: boolean;
    registered: boolean;
    state: SocketState;
  }> {
    try {
      const socketId = await this.waitForConnection(timeout);
      if (!socketId) {
        return {
          socketId: null,
          authenticated: false,
          registered: false,
          state: this.state,
        };
      }

      const authenticated = await this.waitForAuthentication(timeout);
      if (!authenticated) {
        return {
          socketId,
          authenticated: false,
          registered: false,
          state: this.state,
        };
      }

      const registered = await this.waitForRegistration(timeout);
      if (registered) this.state = SocketState.READY;

      return { socketId, authenticated, registered, state: this.state };
    } catch {
      return {
        socketId: null,
        authenticated: false,
        registered: false,
        state: SocketState.ERROR,
      };
    }
  }

  private startHeartbeat(): void {
    this.stopHeartbeat();
    this.heartbeatInterval = setInterval(() => {
      if (this.socket?.connected) this.socket.emit('ping');
    }, 15000);
  }

  private stopHeartbeat(): void {
    if (this.heartbeatInterval) {
      clearInterval(this.heartbeatInterval);
      this.heartbeatInterval = null;
    }
  }

  private settleConnection(socketId: string | null): void {
    if (this.connectionResolve) this.connectionResolve(socketId);
    this.connectionPromise = null;
    this.connectionResolve = null;
    this.connectionReject = null;
    if (this.connectionTimeoutId) {
      clearTimeout(this.connectionTimeoutId);
      this.connectionTimeoutId = null;
    }
  }

  private settleAuth(success: boolean, error?: Error): void {
    if (success) {
      if (this.authResolve) this.authResolve(true);
    } else {
      if (this.authReject) this.authReject(error ?? new Error('Auth failed'));
      else if (this.authResolve) this.authResolve(false);
    }
    this.authPromise = null;
    this.authResolve = null;
    this.authReject = null;
    if (this.authTimeoutId) {
      clearTimeout(this.authTimeoutId);
      this.authTimeoutId = null;
    }
  }

  private settleRegistration(success: boolean, error?: Error): void {
    if (success) {
      if (this.registrationResolve) this.registrationResolve(true);
    } else {
      if (this.registrationReject)
        this.registrationReject(error ?? new Error('Registration failed'));
      else if (this.registrationResolve) this.registrationResolve(false);
    }
    this.registrationPromise = null;
    this.registrationResolve = null;
    this.registrationReject = null;
    if (this.registrationTimeoutId) {
      clearTimeout(this.registrationTimeoutId);
      this.registrationTimeoutId = null;
    }
  }

  private setupCoreListeners(): void {
    if (!this.socket) return;

    this.socket.on('connect', () => {
      this.state = SocketState.CONNECTED;
      this.isConnected = true;
      this.isRegistered = false;
      this.reconnectAttempts = 0;
      this.authRetryCount = 0;
      this.startHeartbeat();
      this.settleConnection(this.socket?.id || null);
      void this.authenticate();
    });

    this.socket.on('disconnect', () => {
      this.state = SocketState.DISCONNECTED;
      this.isConnected = false;
      this.isRegistered = false;
      this.stopHeartbeat();
      this.isProcessing = false;
      this.authRetryCount = 0;
      if (this.authPromise) this.settleAuth(false, new Error('Disconnected'));
      if (this.registrationPromise)
        this.settleRegistration(false, new Error('Disconnected'));
      if (this.connectionPromise) this.settleConnection(null);
    });

    this.socket.on('reconnect', () => {
      this.state = SocketState.CONNECTED;
      this.isConnected = true;
      this.isRegistered = false;
      this.authRetryCount = 0;
      this.startHeartbeat();
      this.settleConnection(this.socket?.id || null);
      void this.authenticate();
    });

    this.socket.on('reconnect_attempt', (attempt: number) => {
      this.reconnectAttempts = attempt;
      this.state = SocketState.CONNECTING;
    });

    this.socket.on('reconnect_failed', () => {
      this.state = SocketState.ERROR;
      if (this.connectionPromise) this.settleConnection(null);
      if (this.authPromise)
        this.settleAuth(false, new Error('Reconnect failed'));
    });

    this.socket.on('connect_error', (error: Error) => {
      this.state = SocketState.ERROR;
      if (this.connectionPromise) this.settleConnection(null);
      if (this.authPromise) this.settleAuth(false, error);
    });

    const onAuthSuccess = () => {
      if (
        this.state === SocketState.AUTHENTICATED ||
        this.state === SocketState.READY
      ) {
        return;
      }
      this.state = SocketState.AUTHENTICATED;
      this.authRetryCount = 0;
      if (this.authPromise) this.settleAuth(true);
      void this.registerDriver();
    };

    this.socket.on('auth-success', onAuthSuccess);
    this.socket.on('authentication-success', onAuthSuccess);

    this.socket.on('auth-error', (data: any) => {
      this.state = SocketState.ERROR;
      this.authRetryCount++;
      const msg =
        (data && typeof data === 'object' && (data.message || data.error)) ||
        'Authentication failed';
      if (this.authPromise) this.settleAuth(false, new Error(msg));

      if (this.authRetryCount < this.maxAuthRetries && this.isConnected) {
        setTimeout(() => {
          if (this.isConnected && this.state !== SocketState.AUTHENTICATED) {
            void this.authenticate();
          }
        }, 2000);
      }
    });

    this.socket.on('driver:registered', () => {
      this.isRegistered = true;
      this.state = SocketState.READY;
      if (this.registrationPromise) this.settleRegistration(true);
    });

    this.socket.on('driver:error', (data: any) => {
      const msg =
        (data && typeof data === 'object' && (data.message || data.error)) ||
        'Driver registration failed';
      if (this.registrationPromise)
        this.settleRegistration(false, new Error(msg));
      this.emitEvent('driver-registration-error', data);
    });

    this.socket.on('error', (error: any) => {
      const msg =
        (error && typeof error === 'object' && error.message) || '';
      if (
        msg === 'Request is no longer pending' ||
        msg === 'Request already being processed' ||
        msg === 'Failed to process response' ||
        msg.includes('already rejected') ||
        msg.includes('already processed')
      ) {
        return;
      }
      this.emitEvent('socket-error', error);
    });

    this.socket.onAny((event: string, ...args: any[]) => {
      const skipEvents = [
        'connect',
        'disconnect',
        'reconnect',
        'reconnect_attempt',
        'reconnect_failed',
        'connect_error',
        'pong',
        'ping',
        'error',
        'auth-success',
        'authentication-success',
        'auth-error',
        'driver:registered',
        'driver:error',
      ];
      if (skipEvents.includes(event)) return;
      this.emitEvent(event, ...args);
    });
  }

  private async registerDriver(): Promise<void> {
    if (!this.socket?.connected) {
      if (this.registrationPromise)
        this.settleRegistration(false, new Error('Socket not connected'));
      return;
    }

    if (this.isRegistered) {
      if (this.registrationPromise) this.settleRegistration(true);
      return;
    }

    try {
      // We do NOT send userId from the client. Backend derives it
      // from the verified socket identity.
      this.state = SocketState.REGISTERING;
      this.socket.emit('driver:register', {});
    } catch (error) {
      if (this.registrationPromise)
        this.settleRegistration(false, error as Error);
    }
  }

  private async authenticate(): Promise<void> {
    if (
      this.state === SocketState.AUTHENTICATED ||
      this.state === SocketState.READY
    ) {
      if (this.authPromise) this.settleAuth(true);
      return;
    }

    if (this.state === SocketState.AUTHENTICATING) return;

    try {
      const token = await getToken();
      if (!token) {
        if (this.authPromise)
          this.settleAuth(false, new Error('No token available'));
        return;
      }

      if (!this.socket?.connected) {
        if (this.authPromise)
          this.settleAuth(false, new Error('Socket not connected'));
        return;
      }

      this.state = SocketState.AUTHENTICATING;

      const authEvent = SOCKET_EVENTS.AUTHENTICATE || 'authenticate';
      // Send ONLY the token. Backend decides everything from DB.
      this.emit(authEvent, { token });
    } catch (error) {
      this.state = SocketState.ERROR;
      if (this.authPromise) this.settleAuth(false, error as Error);
    }
  }

  async driverResponse(
    requestId: string,
    status: 'accepted' | 'rejected',
  ): Promise<{ ok: boolean; reason?: string }> {
    if (!this.socket?.connected) {
      return { ok: false, reason: 'Socket not connected' };
    }

    const ready = await this.waitForReady(10000);
    if (!ready.socketId || !ready.authenticated || !ready.registered) {
      console.error('[DRIVER RESPONSE] Socket not ready', {
        socketId: this.socket?.id,
        state: this.state,
      });
      return { ok: false, reason: 'Socket not ready' };
    }

    if (this.isProcessing) {
      return { ok: false, reason: 'Another response in progress' };
    }

    const action = status === 'accepted' ? 'accept' : 'reject';
    const key = `${requestId}-${action}`;

    if (this.processedRequests.has(key)) {
      return { ok: false, reason: 'Duplicate response' };
    }

    this.isProcessing = true;
    this.processedRequests.add(key);

    try {
      // Do NOT send driverId; backend derives it from the verified socket.
      this.socket.emit('driver-response', { requestId, action });
      return { ok: true };
    } finally {
      setTimeout(() => {
        this.isProcessing = false;
      }, 2000);
      setTimeout(() => {
        this.processedRequests.delete(key);
      }, 5000);
    }
  }

  emit<T = any>(event: string, data?: T): void {
    if (!this.socket?.connected) return;
    this.socket.emit(event, data);
  }

  on<T = any>(event: string, callback: (data: T) => void): void {
    if (!this.listeners.has(event)) {
      this.listeners.set(event, new Set());
    }
    this.listeners.get(event)!.add(callback as Function);
  }

  off<T = any>(event: string, callback: (data: T) => void): void {
    const callbacks = this.listeners.get(event);
    if (callbacks) {
      callbacks.delete(callback as Function);
      if (callbacks.size === 0) this.listeners.delete(event);
    }
  }

  removeAllListeners(event: string): void {
    this.listeners.delete(event);
  }

  private emitEvent(event: string, ...args: any[]): void {
    const callbacks = this.listeners.get(event);
    if (callbacks) callbacks.forEach((cb) => cb(...args));
  }

  isSocketConnected(): boolean {
    return this.isConnected && this.socket?.connected === true;
  }

  isAuthenticatedFlag(): boolean {
    return (
      this.state === SocketState.AUTHENTICATED ||
      this.state === SocketState.READY
    );
  }

  isReady(): boolean {
    return this.state === SocketState.READY;
  }

  getSocketId(): string | null {
    return this.socket?.id || null;
  }

  disconnect(): void {
    this.stopHeartbeat();
    if (this.authPromise) this.settleAuth(false, new Error('Disconnected'));
    if (this.registrationPromise)
      this.settleRegistration(false, new Error('Disconnected'));
    if (this.connectionPromise) this.settleConnection(null);

    if (this.socket) {
      this.socket.removeAllListeners();
      this.socket.disconnect();
      this.socket = null;
    }
    this.state = SocketState.DISCONNECTED;
    this.isConnected = false;
    this.isRegistered = false;
    this.processedRequests.clear();
    this.isProcessing = false;
    this.authRetryCount = 0;
    this.listeners.clear();
  }

  cleanup(): void {
    this.disconnect();
  }
}

export const socketService = SocketService.getInstance();