// src/core/components/cab/rideRequest/GlobalRideRequestPopup.tsx
import React, { useEffect, useState, useCallback, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  SafeAreaView,
  StatusBar,
  Platform,
} from 'react-native';
import Icon from 'react-native-vector-icons/Ionicons';
import { useRideRequestContext } from '../../../contexts/rideRequest/RideRequestContext';
import RideRequestCard from './RideRequestCard';
import { RideRequest } from '../../../types/RideTypes';

const COLORS = {
  white: '#FFFFFF',
  ink: '#111827',
  muted: '#6B7280',
  blue: '#2563EB',
  blueLight: '#DBEAFE',
  soft: '#F9FAFB',
};

const MAX_TIME = 20;
const TOP_SPACER_HEIGHT = Platform.OS === 'android' ? StatusBar.currentHeight ?? 24 : 0;
const TIMER_SIZE = 48;

// Pehle wala circular timer - SEC ke around ghoomta hai
const CircularTimer = ({
  progress,
  seconds,
  urgent,
}: {
  progress: number;
  seconds: number;
  urgent: boolean;
}) => {
  const size = TIMER_SIZE;
  const clamped = Math.max(0, Math.min(1, progress));
  const rightDeg = clamped >= 0.5 ? 0 : -(0.5 - clamped) * 360;
  const leftDeg = clamped >= 0.5 ? -(1 - clamped) * 360 : -180;
  const strokeWidth = 4;
  const innerSize = size - strokeWidth * 2;

  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: COLORS.blueLight,
        position: 'relative',
        overflow: 'hidden',
        shadowColor: COLORS.blue,
        shadowOffset: { width: 0, height: 0 },
        shadowOpacity: urgent ? 0.28 : 0.14,
        shadowRadius: 8,
        elevation: 2,
      }}
    >
      {/* Right half */}
      <View style={{ position: 'absolute', top: 0, right: 0, width: size / 2, height: size, overflow: 'hidden' }}>
        <View style={{ width: size, height: size, position: 'absolute', right: 0, top: 0, transform: [{ rotate: `${rightDeg}deg` }] }}>
          <View style={{ position: 'absolute', right: 0, top: 0, width: size / 2, height: size, backgroundColor: COLORS.blue, borderTopRightRadius: size / 2, borderBottomRightRadius: size / 2 }} />
        </View>
      </View>
      {/* Left half */}
      <View style={{ position: 'absolute', top: 0, left: 0, width: size / 2, height: size, overflow: 'hidden' }}>
        <View style={{ width: size, height: size, position: 'absolute', left: 0, top: 0, transform: [{ rotate: `${leftDeg}deg` }] }}>
          <View style={{ position: 'absolute', left: 0, top: 0, width: size / 2, height: size, backgroundColor: COLORS.blue, borderTopLeftRadius: size / 2, borderBottomLeftRadius: size / 2 }} />
        </View>
      </View>
      {/* Center - SEC */}
      <View
        style={{
          position: 'absolute',
          top: strokeWidth,
          left: strokeWidth,
          width: innerSize,
          height: innerSize,
          borderRadius: innerSize / 2,
          backgroundColor: COLORS.white,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Text style={styles.leftTimerText}>{seconds}</Text>
        <Text style={styles.leftTimerLabel}>SEC</Text>
      </View>
    </View>
  );
};

const LeftTimerItem = ({
  request,
  isActive,
  onPress,
}: {
  request: RideRequest;
  isActive: boolean;
  onPress: () => void;
}) => {
  const getDeadline = () => {
    if (request.expiresAt) {
      const p = Date.parse(request.expiresAt);
      if (Number.isFinite(p)) return p;
    }
    return Date.now() + MAX_TIME * 1000;
  };
  const deadlineRef = useRef(getDeadline());
  const [remainingMs, setRemainingMs] = useState(() => Math.max(0, deadlineRef.current - Date.now()));

  useEffect(() => {
    const id = setInterval(() => {
      setRemainingMs(Math.max(0, deadlineRef.current - Date.now()));
    }, 200);
    return () => clearInterval(id);
  }, []);

  const seconds = Math.ceil(remainingMs / 1000);
  const progress = Math.max(0, Math.min(1, remainingMs / (MAX_TIME * 1000)));
  const urgent = seconds <= 5 && seconds > 0;

  return (
    <TouchableOpacity
      style={[styles.leftItem, isActive && styles.leftItemActive]}
      onPress={onPress}
      activeOpacity={0.85}
    >
      {/* Circular timer - horizontal line hata di */}
      <CircularTimer progress={progress} seconds={seconds} urgent={urgent} />

      <Text style={styles.leftFareLabel}>FARE</Text>
      <Text style={styles.leftFareValue}>₹{request.fare}</Text>
      <Text style={styles.leftName} numberOfLines={1}>
        {request.customer?.name || 'Customer'}
      </Text>
      {isActive ? <View style={styles.leftActiveDot} /> : null}
    </TouchableOpacity>
  );
};

const GlobalRideRequestPopup: React.FC = () => {
  const {
    rideRequests,
    requestCount,
    acceptRide,
    rejectRide,
    dismissRequest,
    isForeground,
  } = useRideRequestContext();

  const [selectedRequestId, setSelectedRequestId] = useState<string | null>(null);
  const rightScrollRef = useRef<React.ElementRef<typeof ScrollView>>(null);
  const leftScrollRef = useRef<React.ElementRef<typeof ScrollView>>(null);
  const itemLayouts = useRef<Map<string, number>>(new Map());

  useEffect(() => {
    if (rideRequests.length === 0) {
      setSelectedRequestId(null);
      return;
    }
    if (!selectedRequestId || !rideRequests.some(r => r.requestId === selectedRequestId)) {
      setSelectedRequestId(rideRequests[0].requestId);
    }
  }, [rideRequests, selectedRequestId]);

  const handleAccept = useCallback((id: string) => acceptRide(id), [acceptRide]);
  const handleReject = useCallback((id: string) => rejectRide(id), [rejectRide]);
  const handleTimeout = useCallback((id: string) => dismissRequest(id), [dismissRequest]);

  const handleLeftPress = useCallback(
    (requestId: string, index: number) => {
      setSelectedRequestId(requestId);
      setTimeout(() => {
        const y = itemLayouts.current.get(requestId);
        if (y !== undefined) {
          rightScrollRef.current?.scrollTo({ y, animated: true });
        } else {
          rightScrollRef.current?.scrollTo({ y: index * 520, animated: true });
        }
      }, 50);
    },
    [],
  );

  if (!isForeground || rideRequests.length === 0) return null;

  const selectedIndex = rideRequests.findIndex(r => r.requestId === selectedRequestId);

  return (
    <View style={styles.screen}>
      <StatusBar barStyle="dark-content" />
      <SafeAreaView style={styles.topSafe}>
        <View style={styles.topSpacer} />
      </SafeAreaView>

      <View style={styles.header}>
        <View style={styles.headerLeft}>
          <View style={styles.headerIcon}>
            <Icon name="car-sport" size={20} color={COLORS.ink} />
          </View>
          <View style={styles.headerText}>
            <Text style={styles.headerTitle}>New Ride Requests</Text>
            <Text style={styles.headerSub}>
              {selectedIndex >= 0
                ? `Showing ${selectedIndex + 1} of ${requestCount}`
                : `${requestCount} request${requestCount > 1 ? 's' : ''}`}
            </Text>
          </View>
        </View>
        <View style={styles.countBadge}>
          <Text style={styles.countText}>{requestCount}</Text>
        </View>
      </View>

      <View style={styles.mainRow}>
        <ScrollView
          ref={leftScrollRef}
          style={styles.leftPanel}
          contentContainerStyle={styles.leftContent}
          showsVerticalScrollIndicator={false}
        >
          {rideRequests.map((request, idx) => (
            <LeftTimerItem
              key={request.requestId}
              request={request}
              isActive={request.requestId === selectedRequestId}
              onPress={() => handleLeftPress(request.requestId, idx)}
            />
          ))}
        </ScrollView>

        <ScrollView
          ref={rightScrollRef}
          style={styles.rightPanel}
          contentContainerStyle={styles.rightContent}
          showsVerticalScrollIndicator={false}
        >
          {rideRequests.map((request, index) => {
            const isVisible = request.requestId === selectedRequestId;
            return (
              <View
                key={request.requestId}
                style={[styles.rightCardWrap, isVisible && styles.rightCardActive]}
                onLayout={e => {
                  itemLayouts.current.set(request.requestId, e.nativeEvent.layout.y);
                }}
              >
                <RideRequestCard
                  request={request}
                  index={index}
                  compact
                  onAccept={() => handleAccept(request.requestId)}
                  onReject={() => handleReject(request.requestId)}
                  onTimeout={() => handleTimeout(request.requestId)}
                />
              </View>
            );
          })}
        </ScrollView>
      </View>

      <SafeAreaView style={styles.bottomSafe} />
    </View>
  );
};

const styles = StyleSheet.create({
  screen: { ...StyleSheet.absoluteFill, flex: 1, backgroundColor: COLORS.white },
  topSafe: { backgroundColor: COLORS.white },
  topSpacer: { height: TOP_SPACER_HEIGHT, backgroundColor: COLORS.white },
  bottomSafe: { backgroundColor: COLORS.white },
  header: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    paddingHorizontal: 14, paddingVertical: 12, backgroundColor: COLORS.white,
    flexShrink: 0,
  },
  headerLeft: { flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 },
  headerIcon: {
    width: 38, height: 38, borderRadius: 12, backgroundColor: COLORS.soft,
    alignItems: 'center', justifyContent: 'center',
  },
  headerText: { flex: 1 },
  headerTitle: { color: COLORS.ink, fontSize: 16, fontWeight: '800', lineHeight: 19 },
  headerSub: { color: COLORS.muted, fontSize: 11, fontWeight: '600', marginTop: 2 },
  countBadge: {
    backgroundColor: COLORS.soft, paddingHorizontal: 12, paddingVertical: 6, borderRadius: 20,
    minWidth: 36, alignItems: 'center', justifyContent: 'center',
  },
  countText: { color: COLORS.ink, fontSize: 14, fontWeight: '800' },
  mainRow: { flex: 1, flexDirection: 'row', backgroundColor: COLORS.white, minHeight: 0 },
  leftPanel: { width: 96, flexGrow: 0, flexShrink: 0, backgroundColor: COLORS.white },
  leftContent: { padding: 8, gap: 8, paddingBottom: 16 },
  leftItem: {
    backgroundColor: COLORS.white, borderRadius: 14,
    paddingVertical: 12, paddingHorizontal: 6, alignItems: 'center', gap: 4, position: 'relative',
  },
  leftItemActive: { backgroundColor: COLORS.soft },
  leftTimerText: { fontSize: 15, fontWeight: '700', color: COLORS.ink, lineHeight: 18 },
  leftTimerLabel: { fontSize: 8, fontWeight: '600', letterSpacing: 1, color: COLORS.muted },
  leftFareLabel: { color: COLORS.muted, fontSize: 9, fontWeight: '600', letterSpacing: 1, marginTop: 2 },
  leftFareValue: { color: COLORS.ink, fontSize: 17, fontWeight: '700' },
  leftName: { color: COLORS.muted, fontSize: 10, fontWeight: '500', textAlign: 'center', maxWidth: '100%' },
  leftActiveDot: { position: 'absolute', top: 8, right: 8, width: 8, height: 8, borderRadius: 4, backgroundColor: COLORS.blue },
  rightPanel: { flex: 1, backgroundColor: COLORS.white },
  rightContent: { padding: 10, gap: 12, paddingBottom: 20 },
  rightCardWrap: { backgroundColor: COLORS.white, borderRadius: 14, overflow: 'hidden', opacity: 0.7 },
  rightCardActive: { backgroundColor: COLORS.white, opacity: 1 },
});

export default GlobalRideRequestPopup;