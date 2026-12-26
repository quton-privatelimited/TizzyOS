// src/core/AppContent.tsx

import React, { useEffect, useRef, useState } from 'react';
import { NavigationContainerRef } from '@react-navigation/native';
import TizzyOS from '../../../navigations';
import { RootStackParamList } from '../../../navigations/RootStackParamList';
import { setGlobalNavigation } from '../../../core/contexts/rideRequest/RideRequestContext';
import { useRideActions } from '../../../core/hooks/cab/useRideActions';
import { useSocketBootstrap } from '../../../core/hooks/cab/useSocketBootstrap';
import GlobalRideRequestPopup from '../../../core/components/cab/rideRequest/GlobalRideRequestPopup';
import { notificationService } from '../../../core/services/notification/NotificationService';
import {
  rideRequestNotification,
  setupNotifeeBackgroundHandler,
} from '../../../core/services/notification/RideRequestNotification';
import { socketService } from '../../../core/utils/socket/socketUtils';
import { rideRequestHandler } from '../../../core/utils/socket/rideRequestHandler';
import { ringtoneService } from '../../../core/services/audio/RingtoneService';
import { NavigationService } from '../../../core/services/navigation/NavigationService';

const AppContent: React.FC = () => {
  const navigationRef = useRef<NavigationContainerRef<RootStackParamList>>(null);
  const [isNavReady, setIsNavReady] = useState(false);
  const actionCallbackSetRef = useRef<boolean>(false);
  const backgroundHandlerSetRef = useRef<boolean>(false);

  const { acceptRide, rejectRide } = useRideActions();

  useSocketBootstrap();

  const handleNavReady = () => {
    setIsNavReady(true);

    if (navigationRef.current) {
      NavigationService.setNavigator(navigationRef.current);
      setGlobalNavigation(navigationRef.current);

      const pendingAction = rideRequestNotification.getPendingAction();
      if (pendingAction) {
        console.log(
          '[AppContent] 📦 Pending action exists after nav ready — will be processed by callback',
        );
      }
    }
  };

  useEffect(() => {
    if (isNavReady && navigationRef.current) {
      NavigationService.setNavigator(navigationRef.current);
      setGlobalNavigation(navigationRef.current);
    }
  }, [navigationRef, isNavReady]);

  // ✅ Register Promise-returning callback; awaited inside RideRequestNotification
  useEffect(() => {
    if (actionCallbackSetRef.current) {
      return;
    }

    rideRequestNotification.setActionCallback(
      async (
        action: 'accept' | 'reject',
        requestId: string,
        bookingId: string,
      ) => {
        try {
          if (action === 'accept') {
            await acceptRide(requestId, bookingId);
          } else if (action === 'reject') {
            await rejectRide(requestId, bookingId);
          }
        } catch (error) {
          console.error('[AppContent] ❌ Ride action failed:', error);
          throw error; // ✅ Let pending action remain for retry
        }
      },
    );

    actionCallbackSetRef.current = true;

    if (!backgroundHandlerSetRef.current) {
      setupNotifeeBackgroundHandler(); // no-op, kept for backward compat
      backgroundHandlerSetRef.current = true;
    }

    return () => {
      rideRequestNotification.clearActionCallback();
      actionCallbackSetRef.current = false;
    };
  }, [acceptRide, rejectRide]);

  useEffect(() => {
    const checkPendingAction = () => {
      const pendingAction = rideRequestNotification.getPendingAction();
      if (pendingAction) {
        console.log('[AppContent] 📦 Pending action detected:', pendingAction);
      }
    };
    const timer = setTimeout(checkPendingAction, 500);
    return () => clearTimeout(timer);
  }, []);

  useEffect(() => {
    const initializeServices = async () => {
      try {
        await notificationService.setup();
        await notificationService.registerFCMToken();

        const { trackPlayerBackgroundHandler } = require('../../../core/services/audio/RingtoneService');
        await trackPlayerBackgroundHandler();

        if (
          rideRequestHandler &&
          typeof rideRequestHandler.startListening === 'function'
        ) {
          rideRequestHandler.startListening();
        }
      } catch (error) {
        console.error('[AppContent] ❌ Service init failed:', error);
      }
    };

    initializeServices();

    return () => {
      socketService.cleanup();
      ringtoneService.cleanup();
      notificationService.cleanup();
      if (
        rideRequestHandler &&
        typeof rideRequestHandler.stopListening === 'function'
      ) {
        rideRequestHandler.stopListening();
      }
    };
  }, []);

  return (
    <>
      <TizzyOS ref={navigationRef} onReady={handleNavReady} />
      <GlobalRideRequestPopup />
    </>
  );
};

export default AppContent;