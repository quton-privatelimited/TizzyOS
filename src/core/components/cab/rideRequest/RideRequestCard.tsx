// src/core/components/cab/rideRequest/RideRequestCard.tsx
import React, { useEffect, useRef, useState, useCallback } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  Animated,
  Vibration,
  Image,
  AppState,
  ActivityIndicator,
  ScrollView,
} from 'react-native';
import Icon from 'react-native-vector-icons/Ionicons';
import { RideRequest } from '../../../types/RideTypes';

const MAX_TIME = 20;
const URGENT_THRESHOLD = 5;
const TIMER_SIZE = 48;

const COLORS = {
  white: '#FFFFFF',
  bg: '#FFFFFF',
  soft: '#F9FAFB',
  ink: '#1F2937',
  muted: '#9CA3AF',
  mutedDark: '#6B7280',
  blue: '#2563EB',
  blueLight: '#DBEAFE',
  divider: '#F3F4F6',
};

const getTimerColor = () => COLORS.blue;
const fallbackDeadlineByRequest = new Map<string, number>();

const getDeadlineForRequest = (request: RideRequest): number => {
  if (request.expiresAt) {
    const parsed = Date.parse(request.expiresAt);
    if (Number.isFinite(parsed)) return parsed;
  }
  const existing = fallbackDeadlineByRequest.get(request.requestId);
  if (existing) return existing;
  const deadline = Date.now() + MAX_TIME * 1000;
  fallbackDeadlineByRequest.set(request.requestId, deadline);
  return deadline;
};
const clearFallbackDeadline = (requestId: string) => {
  fallbackDeadlineByRequest.delete(requestId);
};

interface CircularTimerProps {
  progress: number;
  seconds: number;
  size: number;
  color: string;
  urgent: boolean;
}

const CircularTimer: React.FC<CircularTimerProps> = ({ progress, seconds, size, color, urgent }) => {
  const clamped = Math.max(0, Math.min(1, progress));
  const rightDeg = clamped >= 0.5 ? 0 : -(0.5 - clamped) * 360;
  const leftDeg = clamped >= 0.5 ? -(1 - clamped) * 360 : -180;
  const strokeWidth = 4;
  const innerSize = size - strokeWidth * 2;
  return (
    <View
      style={{
        width: size, height: size, borderRadius: size / 2, backgroundColor: COLORS.blueLight,
        position: 'relative', overflow: 'hidden',
        shadowColor: COLORS.blue, shadowOffset: { width: 0, height: 0 },
        shadowOpacity: urgent ? 0.28 : 0.14, shadowRadius: 8, elevation: 2,
      }}
    >
      <View style={{ position: 'absolute', top: 0, right: 0, width: size / 2, height: size, overflow: 'hidden' }}>
        <View style={{ width: size, height: size, position: 'absolute', right: 0, top: 0, transform: [{ rotate: `${rightDeg}deg` }] }}>
          <View style={{ position: 'absolute', right: 0, top: 0, width: size / 2, height: size, backgroundColor: color, borderTopRightRadius: size / 2, borderBottomRightRadius: size / 2 }} />
        </View>
      </View>
      <View style={{ position: 'absolute', top: 0, left: 0, width: size / 2, height: size, overflow: 'hidden' }}>
        <View style={{ width: size, height: size, position: 'absolute', left: 0, top: 0, transform: [{ rotate: `${leftDeg}deg` }] }}>
          <View style={{ position: 'absolute', left: 0, top: 0, width: size / 2, height: size, backgroundColor: color, borderTopLeftRadius: size / 2, borderBottomLeftRadius: size / 2 }} />
        </View>
      </View>
      <View style={{ position: 'absolute', top: strokeWidth, left: strokeWidth, width: innerSize, height: innerSize, borderRadius: innerSize / 2, backgroundColor: COLORS.white, alignItems: 'center', justifyContent: 'center' }}>
        <Text style={{ fontSize: 15, fontWeight: '700', color: COLORS.ink, lineHeight: 18 }}>{seconds}</Text>
        <Text style={{ fontSize: 8, fontWeight: '600', letterSpacing: 1, color: COLORS.muted }}>SEC</Text>
      </View>
    </View>
  );
};

interface RideRequestCardProps {
  request: RideRequest;
  onAccept?: () => void;
  onReject?: () => void;
  onTimeout: () => void;
  index: number;
  compact?: boolean;
}

const RideRequestCard: React.FC<RideRequestCardProps> = ({
  request, onAccept, onReject, onTimeout, index, compact,
}) => {
  const deadlineRef = useRef<number>(getDeadlineForRequest(request));
  const [remainingMs, setRemainingMs] = useState<number>(() => Math.max(0, deadlineRef.current - Date.now()));
  const [isProcessing, setIsProcessing] = useState(false);
  const [processingAction, setProcessingAction] = useState<'accept' | 'reject' | null>(null);
  const [showDetails, setShowDetails] = useState(false);
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const isMountedRef = useRef<boolean>(true);
  const actionLockedRef = useRef<boolean>(false);
  const timeoutCalledRef = useRef<boolean>(false);
  const requestIdRef = useRef<string>(request.requestId);
  const onTimeoutRef = useRef(onTimeout);
  const pulseAnim = useRef(new Animated.Value(1)).current;
  const acceptScale = useRef(new Animated.Value(1)).current;
  const rejectScale = useRef(new Animated.Value(1)).current;

  const timeLeft = Math.ceil(remainingMs / 1000);
  const progress = Math.max(0, Math.min(1, remainingMs / (MAX_TIME * 1000)));
  const isUrgent = timeLeft <= URGENT_THRESHOLD && timeLeft > 0;
  const timerColor = getTimerColor();

  useEffect(() => { onTimeoutRef.current = onTimeout; }, [onTimeout]);
  useEffect(() => {
    if (!request.expiresAt) return;
    const parsed = Date.parse(request.expiresAt);
    if (Number.isFinite(parsed) && parsed !== deadlineRef.current) {
      deadlineRef.current = parsed;
      setRemainingMs(Math.max(0, parsed - Date.now()));
    }
  }, [request.expiresAt]);

  useEffect(() => {
    if (requestIdRef.current !== request.requestId) {
      requestIdRef.current = request.requestId;
      deadlineRef.current = getDeadlineForRequest(request);
      timeoutCalledRef.current = false;
      actionLockedRef.current = false;
      setIsProcessing(false);
      setProcessingAction(null);
      setShowDetails(false);
      setRemainingMs(Math.max(0, deadlineRef.current - Date.now()));
    }
  }, [request]);

  useEffect(() => {
    isMountedRef.current = true;
    Vibration.vibrate([300, 200, 300], false);
    const tick = () => {
      const remaining = deadlineRef.current - Date.now();
      if (remaining <= 0) {
        setRemainingMs(0);
        if (intervalRef.current) { clearInterval(intervalRef.current); intervalRef.current = null; }
        Vibration.cancel();
        if (isMountedRef.current && !timeoutCalledRef.current && !actionLockedRef.current) {
          timeoutCalledRef.current = true;
          actionLockedRef.current = true;
          setIsProcessing(true);
          setProcessingAction(null);
          clearFallbackDeadline(requestIdRef.current);
          onTimeoutRef.current();
        }
        return;
      }
      setRemainingMs(remaining);
    };
    tick();
    intervalRef.current = setInterval(tick, 100);
    const sub = AppState.addEventListener('change', state => { if (state === 'active') tick(); });
    return () => {
      isMountedRef.current = false;
      if (intervalRef.current) { clearInterval(intervalRef.current); intervalRef.current = null; }
      Vibration.cancel();
      sub?.remove();
      pulseAnim.stopAnimation();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!isUrgent) { pulseAnim.setValue(1); return; }
    Animated.sequence([
      Animated.timing(pulseAnim, { toValue: 1.06, duration: 120, useNativeDriver: true }),
      Animated.timing(pulseAnim, { toValue: 1, duration: 120, useNativeDriver: true }),
    ]).start();
  }, [timeLeft, isUrgent, pulseAnim]);

  const pressIn = useCallback((anim: Animated.Value) => { Animated.spring(anim, { toValue: 0.96, useNativeDriver: true, speed: 40 }).start(); }, []);
  const pressOut = useCallback((anim: Animated.Value) => { Animated.spring(anim, { toValue: 1, useNativeDriver: true, speed: 40 }).start(); }, []);
  const cleanupAction = useCallback(() => {
    if (intervalRef.current) { clearInterval(intervalRef.current); intervalRef.current = null; }
    Vibration.cancel();
  }, []);
  const handleAccept = useCallback(() => {
    if (actionLockedRef.current || isProcessing) return;
    actionLockedRef.current = true; setIsProcessing(true); setProcessingAction('accept');
    cleanupAction(); clearFallbackDeadline(requestIdRef.current);
    if (onAccept) onAccept();
  }, [isProcessing, onAccept, cleanupAction]);
  const handleReject = useCallback(() => {
    if (actionLockedRef.current || isProcessing) return;
    actionLockedRef.current = true; setIsProcessing(true); setProcessingAction('reject');
    cleanupAction(); clearFallbackDeadline(requestIdRef.current);
    if (onReject) onReject();
  }, [isProcessing, onReject, cleanupAction]);

  const getExpiryTime = () => {
    if (!request.expiresAt) return '';
    const date = new Date(request.expiresAt);
    if (Number.isNaN(date.getTime())) return '';
    return date.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  };

  const { customer, booking, fare, pickup, destination, distance, isRetry, batchNumber, expiresAt } = request;
  const customerInitial = (customer?.name || 'C').charAt(0).toUpperCase();

  return (
    <View style={styles.screen}>
      {!compact ? (
        <View style={styles.topBar}>
          <View style={styles.topBarLeft}>
            <View style={styles.logoBadge}>
              <Icon name="car-sport" size={18} color={COLORS.ink} />
            </View>
            <View>
              <Text style={styles.brand}>TizzyOS</Text>
              <Text style={styles.topBarSubtitle}>NEW RIDE REQUEST</Text>
            </View>
          </View>
          <View style={styles.topBarRight}>
            <Text style={styles.requestIndex}>Request {index + 1}</Text>
            {isRetry ? (
              <View style={styles.retryBadgeTop}>
                <Text style={styles.retryBadgeTopText}>RETRY</Text>
              </View>
            ) : null}
          </View>
        </View>
      ) : (
        <View style={styles.compactTopRow}>
          <Text style={styles.requestIndex}>Request {index + 1}</Text>
          {isRetry ? (
            <View style={styles.retryBadgeTop}>
              <Text style={styles.retryBadgeTopText}>RETRY</Text>
            </View>
          ) : null}
        </View>
      )}

      <View style={styles.main}>
        {/* Compact me left bilkul nahi - Global ka left hi kaafi hai, double nahi dikhega */}
        {!compact ? (
          <ScrollView style={styles.leftPanel} contentContainerStyle={styles.leftContent} showsVerticalScrollIndicator={false}>
            <Animated.View style={{ transform: [{ scale: pulseAnim }] }}>
              <CircularTimer progress={progress} seconds={timeLeft} size={TIMER_SIZE} color={timerColor} urgent={isUrgent} />
            </Animated.View>
            <View style={styles.fareBlock}>
              <Text style={styles.fareLabel}>FARE</Text>
              <Text style={styles.fareValue}>₹{fare}</Text>
            </View>
            <Text style={styles.autoDismiss}>{remainingMs <= 0 ? 'Expired' : `${timeLeft}s left`}</Text>
          </ScrollView>
        ) : null}

        <ScrollView style={styles.rightPanel} contentContainerStyle={styles.rightPanelContent} showsVerticalScrollIndicator={false} nestedScrollEnabled>
          <View style={styles.routeCard}>
            <View style={styles.routeHeader}>
              <Text style={styles.routeTitle}>ROUTE</Text>
              <Text style={styles.routeDistance}>{distance} km</Text>
            </View>
            <View style={styles.stopRow}>
              <View style={styles.stopMarkerCol}>
                <View style={styles.pickupDot} />
                <View style={styles.stopConnector} />
              </View>
              <View style={styles.stopContent}>
                <Text style={styles.stopLabel}>PICKUP</Text>
                <Text style={styles.stopAddress} numberOfLines={3}>{pickup?.address || 'Fetching address…'}</Text>
              </View>
            </View>
            <View style={styles.stopRow}>
              <View style={styles.stopMarkerCol}>
                <View style={styles.dropDot}><View style={styles.dropDotInner} /></View>
              </View>
              <View style={styles.stopContent}>
                <Text style={styles.stopLabel}>DROP</Text>
                <Text style={styles.stopAddress} numberOfLines={3}>{destination?.address || 'Fetching address…'}</Text>
              </View>
            </View>
            <View style={styles.seeMoreFade} />
            <TouchableOpacity style={styles.seeMoreClick} onPress={() => setShowDetails(prev => !prev)} activeOpacity={0.6} hitSlop={{ top: 8, bottom: 8, left: 12, right: 12 }}>
              <Text style={styles.seeMoreText}>{showDetails ? 'See Less' : 'See More'}</Text>
              <Icon name={showDetails ? 'chevron-up' : 'chevron-down'} size={15} color={COLORS.mutedDark} />
            </TouchableOpacity>
          </View>

          {showDetails ? (
            <>
              <View style={styles.customerCard}>
                {customer?.profilePicture ? (
                  <Image source={{ uri: customer.profilePicture }} style={styles.avatar} />
                ) : (
                  <View style={styles.avatarPlaceholder}>
                    <Text style={styles.avatarInitial}>{customerInitial}</Text>
                  </View>
                )}
                <View style={styles.customerInfo}>
                  <Text style={styles.customerName} numberOfLines={1}>{customer?.name || 'Customer'}</Text>
                  <Text style={styles.serviceType}>{booking?.serviceType || 'RIDE'}</Text>
                  <Text style={styles.customerSub}>{booking?.bookingId ? `Booking ${booking.bookingId}` : 'New booking'}</Text>
                </View>
                <View style={styles.bookingIdChip}>
                  <Text style={styles.bookingIdText}>#{booking?.bookingId?.slice(-6) || 'N/A'}</Text>
                </View>
              </View>
              {isRetry ? (
                <View style={styles.retryRow}>
                  <Icon name="refresh" size={13} color={COLORS.mutedDark} />
                  <Text style={styles.retryRowText}>Retry request</Text>
                </View>
              ) : null}
              <View style={styles.bookingDetails}>
                <Text style={styles.detailsTitle}>BOOKING DETAILS</Text>
                {booking?.bookingId ? (
                  <View style={styles.bookingDetailRow}>
                    <Text style={styles.bookingDetailLabel}>Booking ID</Text>
                    <Text style={styles.bookingDetailValue} numberOfLines={1}>{booking.bookingId}</Text>
                  </View>
                ) : null}
                {booking?.rideCode ? (
                  <View style={styles.bookingDetailRow}>
                    <Text style={styles.bookingDetailLabel}>Ride Code</Text>
                    <Text style={styles.bookingDetailValue}>{booking.rideCode}</Text>
                  </View>
                ) : null}
                <View style={styles.bookingDetailRow}>
                  <Text style={styles.bookingDetailLabel}>Fare</Text>
                  <Text style={styles.bookingDetailValue}>₹{fare}</Text>
                </View>
                <View style={styles.bookingDetailRow}>
                  <Text style={styles.bookingDetailLabel}>Distance</Text>
                  <Text style={styles.bookingDetailValue}>{distance} km</Text>
                </View>
                <View style={styles.bookingDetailRow}>
                  <Text style={styles.bookingDetailLabel}>Service</Text>
                  <Text style={styles.bookingDetailValue}>{booking?.serviceType || 'RIDE'}</Text>
                </View>
                {batchNumber ? (
                  <View style={styles.bookingDetailRow}>
                    <Text style={styles.bookingDetailLabel}>Batch</Text>
                    <Text style={styles.bookingDetailValue}>#{batchNumber}</Text>
                  </View>
                ) : null}
                {expiresAt ? (
                  <View style={styles.bookingDetailRow}>
                    <Text style={styles.bookingDetailLabel}>Expires</Text>
                    <Text style={styles.bookingDetailValue}>{getExpiryTime()}</Text>
                  </View>
                ) : null}
              </View>
            </>
          ) : null}

          <View style={styles.actionRow}>
            <Animated.View style={[styles.buttonWrap, { transform: [{ scale: rejectScale }] }]}>
              <TouchableOpacity style={[styles.rejectButton, isProcessing && styles.buttonDisabled]} onPress={handleReject} onPressIn={() => pressIn(rejectScale)} onPressOut={() => pressOut(rejectScale)} activeOpacity={0.85} disabled={isProcessing}>
                {processingAction === 'reject' && isProcessing ? <ActivityIndicator size="small" color={COLORS.mutedDark} /> : <Icon name="close" size={17} color={COLORS.mutedDark} />}
                <Text style={styles.rejectText}>{processingAction === 'reject' && isProcessing ? 'Declining…' : 'Cancel'}</Text>
              </TouchableOpacity>
            </Animated.View>
            <Animated.View style={[styles.buttonWrap, styles.acceptWrap, { transform: [{ scale: acceptScale }] }]}>
              <TouchableOpacity style={[styles.acceptButton, isProcessing && styles.buttonDisabled]} onPress={handleAccept} onPressIn={() => pressIn(acceptScale)} onPressOut={() => pressOut(acceptScale)} activeOpacity={0.9} disabled={isProcessing}>
                {processingAction === 'accept' && isProcessing ? <ActivityIndicator size="small" color={COLORS.ink} /> : <Icon name="checkmark" size={17} color={COLORS.ink} />}
                <Text style={styles.acceptText}>{processingAction === 'accept' && isProcessing ? 'Accepting…' : 'Accept'}</Text>
              </TouchableOpacity>
            </Animated.View>
          </View>
        </ScrollView>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: COLORS.white },
  topBar: {
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center',
    paddingHorizontal: 14, paddingVertical: 10, backgroundColor: COLORS.white,
  },
  compactTopRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 12, paddingVertical: 8, backgroundColor: COLORS.white },
  topBarLeft: { flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1 },
  logoBadge: { width: 34, height: 34, borderRadius: 10, backgroundColor: COLORS.soft, alignItems: 'center', justifyContent: 'center' },
  brand: { color: COLORS.ink, fontSize: 15, fontWeight: '700', lineHeight: 18 },
  topBarSubtitle: { color: COLORS.muted, fontSize: 9, fontWeight: '600', letterSpacing: 0.8 },
  topBarRight: { alignItems: 'flex-end', gap: 4 },
  requestIndex: { color: COLORS.mutedDark, fontSize: 11, fontWeight: '600' },
  retryBadgeTop: { backgroundColor: COLORS.soft, paddingHorizontal: 7, paddingVertical: 2, borderRadius: 7 },
  retryBadgeTopText: { color: COLORS.mutedDark, fontSize: 9, fontWeight: '700', letterSpacing: 0.4 },
  main: { flex: 1, flexDirection: 'row', backgroundColor: COLORS.white },
  leftPanel: { width: 84, flexGrow: 0, flexShrink: 0, backgroundColor: COLORS.white },
  leftContent: { alignItems: 'center', paddingHorizontal: 6, paddingTop: 18, paddingBottom: 18, gap: 8 },
  fareBlock: { alignItems: 'center', width: '100%' },
  fareLabel: { color: COLORS.muted, fontSize: 9, fontWeight: '600', letterSpacing: 1 },
  fareValue: { color: COLORS.ink, fontSize: 18, fontWeight: '700', marginTop: 2 },
  autoDismiss: { color: COLORS.muted, fontSize: 10, fontWeight: '500', textAlign: 'center' },
  rightPanel: { flex: 1, backgroundColor: COLORS.white },
  rightPanelContent: { padding: 12, gap: 10, paddingBottom: 18 },
  routeCard: { backgroundColor: COLORS.soft, borderRadius: 14, padding: 12, paddingBottom: 8 },
  routeHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 },
  routeTitle: { fontSize: 10, fontWeight: '700', color: COLORS.muted, letterSpacing: 0.7 },
  routeDistance: { fontSize: 12, fontWeight: '700', color: COLORS.ink },
  stopRow: { flexDirection: 'row' },
  stopMarkerCol: { width: 14, alignItems: 'center' },
  pickupDot: { width: 9, height: 9, borderRadius: 5, backgroundColor: COLORS.mutedDark, marginTop: 4 },
  stopConnector: { width: 1, flex: 1, minHeight: 22, backgroundColor: '#E5E7EB', marginVertical: 4 },
  dropDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: COLORS.white, borderWidth: 1.2, borderColor: COLORS.mutedDark, marginTop: 4, alignItems: 'center', justifyContent: 'center' },
  dropDotInner: { width: 4, height: 4, borderRadius: 2, backgroundColor: COLORS.mutedDark },
  stopContent: { flex: 1, marginLeft: 9, paddingBottom: 8 },
  stopLabel: { fontSize: 9, fontWeight: '700', color: COLORS.muted, letterSpacing: 0.7, marginBottom: 2 },
  stopAddress: { fontSize: 13, fontWeight: '600', color: COLORS.ink, lineHeight: 18 },
  seeMoreFade: { marginTop: 8, height: 10, shadowColor: '#000', shadowOffset: { width: 0, height: -4 }, shadowOpacity: 0.06, shadowRadius: 8, elevation: 2 },
  seeMoreClick: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4, paddingVertical: 6 },
  seeMoreText: { color: COLORS.ink, fontSize: 12.5, fontWeight: '700' },
  customerCard: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: COLORS.soft, borderRadius: 12, padding: 10 },
  avatar: { width: 44, height: 44, borderRadius: 22 },
  avatarPlaceholder: { width: 44, height: 44, borderRadius: 22, backgroundColor: COLORS.white, alignItems: 'center', justifyContent: 'center' },
  avatarInitial: { color: COLORS.ink, fontSize: 18, fontWeight: '700' },
  customerInfo: { flex: 1 },
  customerName: { color: COLORS.ink, fontSize: 15, fontWeight: '700' },
  serviceType: { color: COLORS.mutedDark, fontSize: 11, fontWeight: '600', marginTop: 1 },
  customerSub: { color: COLORS.muted, fontSize: 11, fontWeight: '500', marginTop: 2 },
  bookingIdChip: { backgroundColor: COLORS.white, paddingHorizontal: 7, paddingVertical: 3, borderRadius: 8 },
  bookingIdText: { color: COLORS.mutedDark, fontSize: 10, fontWeight: '600' },
  retryRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, backgroundColor: COLORS.soft, borderRadius: 10, paddingVertical: 7 },
  retryRowText: { color: COLORS.mutedDark, fontSize: 11, fontWeight: '600' },
  bookingDetails: { backgroundColor: COLORS.soft, borderRadius: 12, padding: 11, gap: 8 },
  detailsTitle: { fontSize: 10, fontWeight: '700', color: COLORS.muted, letterSpacing: 0.5 },
  bookingDetailRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 10 },
  bookingDetailLabel: { fontSize: 11, fontWeight: '500', color: COLORS.muted, textTransform: 'uppercase' },
  bookingDetailValue: { fontSize: 12, fontWeight: '600', color: COLORS.ink, textAlign: 'right', flex: 1 },
  actionRow: { flexDirection: 'row', gap: 8, marginTop: 2, paddingTop: 10 },
  buttonWrap: { flex: 1 },
  acceptWrap: { flex: 1.4 },
  rejectButton: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5, height: 48, borderRadius: 12, backgroundColor: COLORS.soft },
  rejectText: { color: COLORS.mutedDark, fontSize: 13.5, fontWeight: '700' },
  acceptButton: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5, height: 48, borderRadius: 12, backgroundColor: '#EDEFF2' },
  acceptText: { color: COLORS.ink, fontSize: 14, fontWeight: '700' },
  buttonDisabled: { opacity: 0.6 },
});

export default RideRequestCard;