
import notifee, {
  AndroidImportance,
  AndroidVisibility,
  AndroidLaunchActivityFlag,
} from '@notifee/react-native';
import { Platform, PermissionsAndroid } from 'react-native';
import { ringtoneService } from '../audio/RingtoneService';

interface RideRequestData {
  requestId: string;
  bookingId: string;
  fare: string;
  pickup: string;
  destination: string;
  distance: string;
  pickupLat: number;
  pickupLng: number;
  dropLat: number;
  dropLng: number;
  expiresAt?: string;
  customerName?: string;
  serviceType?: string;
  rideCode?: string;
}

type RideActionCallback = (
  action: 'accept' | 'reject',
  requestId: string,
  bookingId: string,
) => Promise<void>;

interface PendingAction {
  action: 'accept' | 'reject';
  requestId: string;
  bookingId: string;
  timestamp: number;
}

class RideRequestNotification {
  private static instance: RideRequestNotification;

  private activeRequests: Map<
    string,
    {
      expiresAt: Date;
      notificationId: string;
      data: RideRequestData;
      interval: ReturnType<typeof setInterval> | null;
    }
  > = new Map();

  private actionCallback: RideActionCallback | null = null;
  private channelId: string | null = null;
  private isRingtonePlaying = false;
  private pendingAction: PendingAction | null = null;
  private initPromise: Promise<void> | null = null;
  private isProcessingAction = false;

  private constructor() {
    void this.init();
    console.log('[RideRequestNotification] 🏗️ Instance created');
  }

  private async init(): Promise<void> {
    if (this.initPromise) return this.initPromise;

    this.initPromise = (async () => {
      try {
        console.log('[RideRequestNotification] 🔧 Initializing...');

        if (Platform.OS === 'android' && Platform.Version >= 33) {
          const granted = await PermissionsAndroid.check(
            PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS,
          );

          if (!granted) {
            await PermissionsAndroid.request(
              PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS,
            );
          }
        }

        await this.createChannel();
        await ringtoneService.setup();
        await this.loadPendingAction();

        console.log('[RideRequestNotification] ✅ Initialized');
      } catch (error) {
        console.error('[RideRequestNotification] ❌ Init error:', error);
      }
    })();

    return this.initPromise;
  }

  private async createChannel(): Promise<void> {
    try {
      this.channelId = await notifee.createChannel({
        id: 'ride_requests',
        name: 'Ride Requests',
        importance: AndroidImportance.HIGH,
        vibration: true,
        sound: 'ride_request',
        visibility: AndroidVisibility.PUBLIC,
        bypassDnd: true,
      });

      console.log(
        '[RideRequestNotification] ✅ Channel created:',
        this.channelId,
      );
    } catch (error) {
      console.error(
        '[RideRequestNotification] ❌ Channel creation error:',
        error,
      );
    }
  }

  static getInstance(): RideRequestNotification {
    if (!RideRequestNotification.instance) {
      RideRequestNotification.instance = new RideRequestNotification();
    }

    return RideRequestNotification.instance;
  }

  setActionCallback(callback: RideActionCallback): void {
    console.log('[RideRequestNotification] 🔗 Action callback set');
    this.actionCallback = callback;

    if (this.pendingAction) {
      void this.processPendingAction();
    }
  }

  clearActionCallback(): void {
    console.log('[RideRequestNotification] 🧹 Action callback cleared');
    this.actionCallback = null;
  }

  private storePendingAction(
    action: 'accept' | 'reject',
    requestId: string,
    bookingId: string,
  ): void {
    this.pendingAction = {
      action,
      requestId,
      bookingId,
      timestamp: Date.now(),
    };
  }

  private async loadPendingAction(): Promise<void> {
    console.log('[RideRequestNotification] 📂 Checking for pending action...');
  }

  private clearPendingAction(): void {
    this.pendingAction = null;
  }

  getPendingAction(): PendingAction | null {
    return this.pendingAction;
  }

  private async processPendingAction(): Promise<void> {
    if (!this.pendingAction || this.isProcessingAction || !this.actionCallback) {
      return;
    }

    const { action, requestId, bookingId } = this.pendingAction;

    this.isProcessingAction = true;

    try {
      await this.actionCallback(action, requestId, bookingId);
      this.clearPendingAction();
    } catch (error) {
      console.error(
        '[RideRequestNotification] ❌ Pending action processing failed:',
        error,
      );
    } finally {
      this.isProcessingAction = false;
    }
  }

  async showRideRequest(data: RideRequestData): Promise<void> {
    console.log('[RideRequestNotification] 📱 showRideRequest()', {
      requestId: data.requestId,
      bookingId: data.bookingId,
      customerName: data.customerName,
      fare: data.fare,
    });

    try {
      await this.init();

      if (!this.channelId) {
        await this.createChannel();
      }

      const notificationId = `ride-request-${data.requestId}`;

      let expiryDate: Date;

      if (data.expiresAt) {
        const parsedExpiry = new Date(data.expiresAt);

        expiryDate =
          !Number.isNaN(parsedExpiry.getTime()) &&
          parsedExpiry.getTime() > Date.now()
            ? parsedExpiry
            : new Date(Date.now() + 20000);
      } else {
        expiryDate = new Date(Date.now() + 20000);
      }

      const existing = this.activeRequests.get(data.requestId);

      if (existing?.interval) {
        clearInterval(existing.interval);
      }

      this.activeRequests.set(data.requestId, {
        expiresAt: expiryDate,
        notificationId,
        data,
        interval: null,
      });

      await this.updateNotification(data.requestId);

      this.startCountdown(data.requestId);

      if (!this.isRingtonePlaying) {
        await ringtoneService.playRideRequestRingtone();
        this.isRingtonePlaying = true;
      }
    } catch (error) {
      console.error(
        '[RideRequestNotification] ❌ Error showing ride request:',
        error,
      );
    }
  }

  private async updateNotification(requestId: string): Promise<void> {
    const currentData = this.activeRequests.get(requestId);

    if (!currentData) return;

    const { data, expiresAt, notificationId } = currentData;

    const remaining = Math.max(
      0,
      Math.ceil((expiresAt.getTime() - Date.now()) / 1000),
    );

    const customerName = data.customerName?.trim() || 'Customer';
    const fareAmount = `Rs.${data.fare}`;
    const pickupText = data.pickup || 'Pickup location';
    const dropText = data.destination || 'Drop location';

    await notifee.displayNotification({
      id: notificationId,
      title: `${customerName} - ${fareAmount} (${remaining}s)`,
      body: `${pickupText} → ${dropText}`,
      data: {
        type: 'ride_request',
        requestId: data.requestId,
        bookingId: data.bookingId,
        fare: data.fare,
        pickup: data.pickup,
        destination: data.destination,
        distance: data.distance,
        pickupLat: String(data.pickupLat),
        pickupLng: String(data.pickupLng),
        dropLat: String(data.dropLat),
        dropLng: String(data.dropLng),
        customerName: data.customerName || '',
        serviceType: data.serviceType || '',
        rideCode: data.rideCode || '',
        expiresAt: expiresAt.toISOString(),
      },
      android: {
        channelId: this.channelId || 'ride_requests',
        importance: AndroidImportance.HIGH,
        visibility: AndroidVisibility.PUBLIC,

        // Notification body tap only opens the app.
        // No Accept or Decline action buttons.
        pressAction: {
          id: 'default',
          launchActivity: 'default',
          launchActivityFlags: [AndroidLaunchActivityFlag.SINGLE_TOP],
        },

        vibrationPattern: [500, 300, 500, 300],
        sound: 'ride_request',
      },
      ios: {
        sound: 'ride_request.caf',
        critical: true,
        interruptionLevel: 'critical',
      },
    });
  }

  private startCountdown(requestId: string): void {
    console.log(
      '[RideRequestNotification] ⏱️ Starting countdown:',
      requestId,
    );

    const requestData = this.activeRequests.get(requestId);

    if (!requestData) return;

    if (requestData.interval) {
      clearInterval(requestData.interval);
    }

    let isUpdating = false;

    const interval = setInterval(async () => {
      if (isUpdating) return;

      const currentData = this.activeRequests.get(requestId);

      if (!currentData) {
        clearInterval(interval);
        return;
      }

      const remaining = Math.max(
        0,
        Math.ceil(
          (currentData.expiresAt.getTime() - Date.now()) / 1000,
        ),
      );

      console.log(
        `[RideRequestNotification] ⏳ ${requestId}: ${remaining}s remaining`,
      );

      if (remaining <= 0) {
        clearInterval(interval);

        console.log(
          `[RideRequestNotification] ⏰ Request ${requestId} expired`,
        );

        const bookingId = currentData.data.bookingId;

        await this.dismissRequest(requestId);

        // Keep the existing automatic expiry rejection behavior.
        if (this.actionCallback) {
          try {
            await this.actionCallback('reject', requestId, bookingId);
          } catch (error) {
            console.error(
              '[RideRequestNotification] ❌ Expiry callback failed:',
              error,
            );
          }
        }

        return;
      }

      isUpdating = true;

      try {
        // Update every second, not only on even seconds.
        await this.updateNotification(requestId);
      } catch (error) {
        console.error(
          '[RideRequestNotification] ❌ Countdown update failed:',
          error,
        );
      } finally {
        isUpdating = false;
      }
    }, 1000);

    requestData.interval = interval;
    this.activeRequests.set(requestId, requestData);
  }

  async dismissRequest(requestId: string): Promise<void> {
    const requestData = this.activeRequests.get(requestId);

    if (!requestData) return;

    if (requestData.interval) {
      clearInterval(requestData.interval);
    }

    await notifee.cancelNotification(requestData.notificationId);

    this.activeRequests.delete(requestId);

    if (this.activeRequests.size === 0) {
      await ringtoneService.stopRingtone();
      this.isRingtonePlaying = false;
    }
  }

  async dismissAllRequests(): Promise<void> {
    const requestIds = Array.from(this.activeRequests.keys());

    for (const requestId of requestIds) {
      const requestData = this.activeRequests.get(requestId);

      if (requestData?.interval) {
        clearInterval(requestData.interval);
      }

      await notifee.cancelNotification(`ride-request-${requestId}`);
    }

    this.activeRequests.clear();

    await ringtoneService.stopRingtone();
    this.isRingtonePlaying = false;
  }

  async dismiss(): Promise<void> {
    await this.dismissAllRequests();
  }

  async dismissRequestById(requestId: string): Promise<void> {
    await this.dismissRequest(requestId);
  }

  // Retained for compatibility with existing NotificationService imports.
  // Notification body tap ("default") must NOT accept or reject a ride.
  async handleAction(
    actionId: string,
    data: Record<string, any>,
  ): Promise<void> {
    if (actionId === 'default') {
      console.log(
        '[RideRequestNotification] 📲 Notification tapped; app should open.',
      );
      return;
    }

    if (this.isProcessingAction) {
      console.log(
        '[RideRequestNotification] ⏭️ Duplicate action ignored:',
        actionId,
      );
      return;
    }

    // Legacy action IDs are retained only for compatibility.
    // New notifications no longer expose these buttons.
    const isAccept = actionId.startsWith('accept_ride_');
    const isReject = actionId.startsWith('reject_ride_');

    if (!isAccept && !isReject) return;

    const requestId =
      data.requestId ||
      actionId.replace(/^(accept|reject)_ride_/, '');

    const bookingId = data.bookingId || '';

    if (!requestId || !bookingId) {
      console.warn(
        '[RideRequestNotification] ⚠️ Missing requestId or bookingId',
      );
      return;
    }

    this.isProcessingAction = true;

    try {
      const action = isAccept ? 'accept' : 'reject';

      this.storePendingAction(action, requestId, bookingId);

      await this.dismissRequest(requestId);

      if (this.actionCallback) {
        await this.actionCallback(action, requestId, bookingId);
        this.clearPendingAction();
      }
    } catch (error) {
      console.error(
        '[RideRequestNotification] ❌ handleAction failed:',
        error,
      );
    } finally {
      this.isProcessingAction = false;
    }
  }

  isRequestActive(requestId?: string): boolean {
    if (requestId) {
      return this.activeRequests.has(requestId);
    }

    return this.activeRequests.size > 0;
  }

  getActiveRequestIds(): string[] {
    return Array.from(this.activeRequests.keys());
  }

  getActiveRequestCount(): number {
    return this.activeRequests.size;
  }
}

export const rideRequestNotification =
  RideRequestNotification.getInstance();

export const setupNotifeeBackgroundHandler = (): void => {
  console.log(
    '[RideRequestNotification] ℹ️ Background handler is registered in NotificationService.setup().',
  );
};
