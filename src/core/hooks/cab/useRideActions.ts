// src/hooks/cab/useRideActions.ts

import { useCallback, useState, useRef } from 'react';
import { socketService } from '../../../core/utils/socket/socketUtils';
import { rideRequestSocketHandler } from '../../../api/connections/handlers/sockets/rideRequestSocketHandler';
import { rideStatusSocketHandler } from '../../../api/connections/handlers/sockets/rideStatusSocketHandler';
import { driverRideApi } from '../../../api/features/private/driverRidePrivateSlice';
import { NavigationService } from '../../services/navigation/NavigationService';
import { getToken } from '../../../api/connections/token/tokenSlice';

const extractUserIdFromToken = (token: string): string | null => {
  try {
    const parts = token.split('.');
    if (parts.length !== 3) return null;
    const payload = JSON.parse(atob(parts[1]));
    return payload.userId || payload.sub || null;
  } catch {
    return null;
  }
};

interface UseRideActionsReturn {
  acceptRide: (requestId: string, bookingId: string) => Promise<void>;
  rejectRide: (requestId: string, bookingId?: string) => Promise<void>;
  isProcessing: boolean;
  error: string | null;
  clearError: () => void;
}

const processedStatusEvents = new Map<string, number>();
const DEDUPLICATION_MS = 5000;

let acceptInProgress = false;

/**
 * How long to wait for a socket-driven acceptance (accept event or
 * ride-status-change with status="accepted") before attempting a
 * REST fallback. Kept well below the backend request TTL so the
 * fallback doesn't hit "Request is no longer pending" (status=timeout).
 */
const SOCKET_ACCEPT_WAIT_MS = 8000;

/** Extra delay after auth is confirmed, before REST fallback runs. */
const REST_FALLBACK_DELAY_MS = 3000;

export const useRideActions = (): UseRideActionsReturn => {
  const [isProcessing, setIsProcessing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isRejecting = useRef<boolean>(false);
  const isAccepting = useRef<boolean>(false);
  const hasNavigatedRef = useRef<boolean>(false);
  const cleanupRef = useRef<(() => void) | null>(null);
  const processedRequests = useRef<Set<string>>(new Set());
  const navigationTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(
    null,
  );
  const restFallbackTimerRef = useRef<ReturnType<typeof setTimeout> | null>(
    null,
  );

  const acceptLockRef = useRef<Record<string, boolean>>({});
  const rejectLockRef = useRef<Record<string, boolean>>({});

  const cleanupListeners = useCallback(() => {
    if (cleanupRef.current) {
      cleanupRef.current();
      cleanupRef.current = null;
    }
    if (navigationTimeoutRef.current) {
      clearTimeout(navigationTimeoutRef.current);
      navigationTimeoutRef.current = null;
    }
    if (restFallbackTimerRef.current) {
      clearTimeout(restFallbackTimerRef.current);
      restFallbackTimerRef.current = null;
    }
  }, []);

  const navigateToRideTracking = useCallback(
    async (trackingId: string, bookingId?: string, quoteId?: string) => {
      if (hasNavigatedRef.current) return;
      if (!trackingId) {
        console.error('[useRideActions] ❌ No trackingId');
        return;
      }
      if (!quoteId) {
        console.error('[useRideActions] ❌ No quoteId from backend');
        return;
      }

      hasNavigatedRef.current = true;
      cleanupListeners();

      try {
        await NavigationService.navigate('RideTracking', {
          trackingId,
          bookingId,
          quoteId,
        });
        console.log('[useRideActions] ✅ Navigation to RideTracking completed');
      } catch (err) {
        console.error('[useRideActions] ❌ Navigation failed:', err);
        hasNavigatedRef.current = false;
        throw err;
      }
    },
    [cleanupListeners],
  );

  const acceptRide = useCallback(
    async (requestId: string, bookingId: string): Promise<void> => {
      const key = `${requestId}-accept`;

      if (acceptInProgress) return;
      if (acceptLockRef.current[requestId]) return;
      if (processedRequests.current.has(key)) return;
      if (isAccepting.current) return;
      if (isProcessing) return;

      console.log('[useRideActions] ✅ Accepting ride:', requestId);

      acceptInProgress = true;
      isAccepting.current = true;
      acceptLockRef.current[requestId] = true;
      setIsProcessing(true);
      setError(null);
      hasNavigatedRef.current = false;
      processedRequests.current.add(key);
      cleanupListeners();

      try {
        const token = await getToken();
        const driverId = token ? extractUserIdFromToken(token) || '' : '';

        if (!driverId) {
          throw new Error('Could not derive driver id from token');
        }

        // If socket is not connected/authenticated, try to bring it up.
        if (!socketService.isSocketConnected()) {
          try {
            await socketService.connect();
          } catch (e) {
            console.warn('[useRideActions] Socket reconnect failed:', e);
          }
        }

        const isSocketConnected = socketService.isSocketConnected();

        if (!isSocketConnected) {
          // Socket is truly down — REST fallback is the only path.
          console.warn(
            '[useRideActions] Socket not connected — using REST accept',
          );
          const result = await driverRideApi.acceptRideRequest(requestId);
          if (result?.trackingId) {
            await navigateToRideTracking(
              result.trackingId,
              result.bookingId || bookingId,
              result.quoteId,
            );
          } else {
            throw new Error('No trackingId in REST response');
          }
          return;
        }

        // Socket path: wait for backend confirmation.
        let trackingReceived = false;
        let navigationDone = false;

        const tryNavigate = async (data: any) => {
          const tid =
            data?.trackingId || data?.tracking_id || data?.id || data?._id;
          const bid = data?.bookingId || data?.booking_id || bookingId;
          const qid = data?.quoteId || data?.quote_id;
          if (tid && qid && !trackingReceived && !navigationDone) {
            trackingReceived = true;
            navigationDone = true;
            await navigateToRideTracking(tid, bid, qid);
          }
        };

        const rideAcceptedHandler = async (data: any) => {
          await tryNavigate(data);
        };

        const statusChangeHandler = async (data: any) => {
          const status = data?.status || '';
          const tid =
            data?.trackingId || data?.tracking_id || data?.id || data?._id;
          const bid = data?.bookingId || data?.booking_id || bookingId;

          if (status === 'accepted' && tid) {
            const eventKey = `${bid}:${tid}:${status}`;
            const now = Date.now();
            const lastProcessed = processedStatusEvents.get(eventKey);
            if (
              lastProcessed &&
              now - lastProcessed < DEDUPLICATION_MS
            ) {
              return;
            }
            processedStatusEvents.set(eventKey, now);
            await tryNavigate(data);
          }
        };

        rideRequestSocketHandler.on('accept', rideAcceptedHandler);
        rideStatusSocketHandler.on(
          'ride-status-change',
          statusChangeHandler,
        );

        cleanupRef.current = () => {
          rideRequestSocketHandler.off('accept', rideAcceptedHandler);
          rideStatusSocketHandler.off(
            'ride-status-change',
            statusChangeHandler,
          );
        };

        // Fire the socket response and inspect whether it was accepted.
        const emitResult = await rideRequestSocketHandler.emitDriverResponse(
          requestId,
          'accepted',
        );

        if (!emitResult.ok) {
          console.warn(
            '[useRideActions] Socket accept rejected:',
            emitResult.reason,
          );
          // Do NOT silently fall back to REST for auth failures —
          // those indicate a real configuration problem.
          if (emitResult.reason === 'Socket not ready') {
            throw new Error(
              'Socket authentication not completed. Please retry after login.',
            );
          }
          // Duplicate / in-progress: harmless, just return.
          if (
            emitResult.reason === 'Duplicate response' ||
            emitResult.reason === 'Another response in progress'
          ) {
            return;
          }
        }

        // Give the backend time to emit `accept` / status-change.
        // If nothing arrives, then — and only then — try REST.
        navigationTimeoutRef.current = setTimeout(async () => {
          if (hasNavigatedRef.current || trackingReceived || navigationDone) {
            return;
          }

          // REST fallback runs only if socket auth was actually ready.
          restFallbackTimerRef.current = setTimeout(async () => {
            if (hasNavigatedRef.current || trackingReceived || navigationDone) {
              return;
            }
            try {
              console.warn(
                '[useRideActions] Socket accept had no response — REST fallback',
              );
              const result =
                await driverRideApi.acceptRideRequest(requestId);
              if (result?.trackingId) {
                await navigateToRideTracking(
                  result.trackingId,
                  result.bookingId || bookingId,
                  result.quoteId,
                );
              } else {
                throw new Error('No trackingId in REST fallback response');
              }
            } catch (err: any) {
              console.error(
                '[useRideActions] ❌ REST fallback failed:',
                err?.message || err,
              );
              setError(err?.message || 'Failed to accept ride');
            }
          }, REST_FALLBACK_DELAY_MS);
        }, SOCKET_ACCEPT_WAIT_MS);
      } catch (err: any) {
        console.error('[useRideActions] ❌ Error accepting ride:', err);
        setError(err.message || 'Failed to accept ride');
        cleanupListeners();
        throw err;
      } finally {
        setIsProcessing(false);
        acceptInProgress = false;
        setTimeout(() => {
          isAccepting.current = false;
          delete acceptLockRef.current[requestId];
          processedRequests.current.delete(key);
        }, 2000);
      }
    },
    [isProcessing, cleanupListeners, navigateToRideTracking],
  );

  const rejectRide = useCallback(
    async (requestId: string, _bookingId?: string): Promise<void> => {
      const key = `${requestId}-reject`;

      if (rejectLockRef.current[requestId]) return;
      if (processedRequests.current.has(key)) return;
      if (isRejecting.current) return;
      if (isProcessing) return;

      isRejecting.current = true;
      rejectLockRef.current[requestId] = true;
      setIsProcessing(true);
      setError(null);
      processedRequests.current.add(key);

      try {
        const token = await getToken();
        const driverId = token ? extractUserIdFromToken(token) || '' : '';
        if (!driverId) {
          throw new Error('Could not derive driver id from token');
        }

        if (!socketService.isSocketConnected()) {
          try {
            await socketService.connect();
          } catch {
            /* ignore — REST path below will handle it */
          }
        }

        if (socketService.isSocketConnected()) {
          const emitResult =
            await rideRequestSocketHandler.emitDriverResponse(
              requestId,
              'rejected',
            );
          if (
            !emitResult.ok &&
            emitResult.reason !== 'Duplicate response' &&
            emitResult.reason !== 'Another response in progress'
          ) {
            throw new Error(emitResult.reason || 'Reject failed');
          }
        } else {
          await driverRideApi.rejectRideRequest(requestId);
        }
      } catch (err: any) {
        console.error('[useRideActions] ❌ Error rejecting ride:', err);
        setError(err.message || 'Failed to reject ride');
        throw err;
      } finally {
        setIsProcessing(false);
        setTimeout(() => {
          isRejecting.current = false;
          delete rejectLockRef.current[requestId];
          processedRequests.current.delete(key);
        }, 2000);
      }
    },
    [isProcessing],
  );

  const clearError = useCallback(() => {
    setError(null);
  }, []);

  return { acceptRide, rejectRide, isProcessing, error, clearError };
};

function atob(encoded: string): string {
  const base64 = encoded.replace(/-/g, '+').replace(/_/g, '/');
  const padded = base64.padEnd(
    base64.length + ((4 - (base64.length % 4)) % 4),
    '=',
  );
  if (typeof (globalThis as any).atob === 'function') {
    const binary = (globalThis as any).atob(padded);
    try {
      const percentEncoded = Array.prototype.map
        .call(
          binary,
          (c: string) =>
            '%' + ('00' + c.charCodeAt(0).toString(16)).slice(-2),
        )
        .join('');
      return decodeURIComponent(percentEncoded);
    } catch {
      return binary;
    }
  }
  const chars =
    'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/=';
  const str = padded.replace(/=+$/, '');
  let output = '';
  let bc = 0;
  let bs = 0;
  let buffer = 0;
  let idx = 0;
  while ((buffer = chars.indexOf(str.charAt(idx++))) !== -1) {
    bs = bc % 4 ? bs * 64 + buffer : buffer;
    if (bc++ % 4) {
      output += String.fromCharCode(255 & (bs >> ((-2 * bc) & 6)));
    }
  }
  try {
    const percentEncoded = Array.prototype.map
      .call(
        output,
        (c: string) =>
          '%' + ('00' + c.charCodeAt(0).toString(16)).slice(-2),
      )
      .join('');
    return decodeURIComponent(percentEncoded);
  } catch {
    return output;
  }
}