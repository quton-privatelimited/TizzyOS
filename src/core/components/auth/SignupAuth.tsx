import React, { useState, useRef, useEffect, useCallback } from 'react';
import {
  View, Text, TextInput, TouchableOpacity, StyleSheet, Alert,
  ActivityIndicator, Platform, StatusBar, Keyboard, ScrollView,
  Animated, Easing, Modal, Linking, Image,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import { StackNavigationProp } from '@react-navigation/stack';
import Icon from 'react-native-vector-icons/Feather';
import CountryPicker, { Country, CountryCode } from 'react-native-country-picker-modal';
import LottieView from 'lottie-react-native';

import ProudDriverSvg from '../../../assets/svg/illustrations/undraw_proud-driver_2p9c.svg';
import DeliveryTruckSvg from '../../../assets/svg/illustrations/undraw_delivery-truck_mjui.svg';
import VisualDataSvg from '../../../assets/svg/illustrations/undraw_visual-data_1eya.svg';
import TravelingSvg from '../../../assets/svg/illustrations/undraw_traveling_c18z.svg';

import { RootStackParamList } from '../../types/NavigationTypes';
import { sendOtp, verifyOtp, resendOtp } from '../../../api/features/public/authPublicSlice';
import { ApiError } from '../../../core/utils/handler/apiClient';

type NavigationProp = StackNavigationProp<RootStackParamList>;

// Blue palette (TizzyOS)
const primaryColor = '#1D4ED8';
const heroBg = '#FFFFFF';
const errorColor = '#DC2626';
const backgroundColor = '#FFFFFF';
const fieldColor = '#FFFFFF';
const borderColor = '#D1D5DB';
const disabledButtonBg = '#F3F4F6';
const disabledButtonText = '#9CA3AF';

const TERMS_URL = 'https://docs.tizzyos.com/terms-conditions';
const PRIVACY_URL = 'https://docs.tizzyos.com/privacy-policy';
const successAnimation = require('../../components/animations/lotties/successcheck.json');
const RESEND_DELAY_SECONDS = 30;
const PHONE_LENGTH = 10;

// Development OTP bypass: any 6-digit code works when backend skips Twilio.
const DEV_BYPASS_CODE = '000000';

export default function SignupScreen() {
  const navigation = useNavigation<NavigationProp>();
  const [step, setStep] = useState<'phone' | 'otp'>('phone');
  const [phone, setPhone] = useState('');
  const [countryCode, setCountryCode] = useState<CountryCode>('IN');
  const [callingCode, setCallingCode] = useState('91');
  const [isCountryPickerVisible, setIsCountryPickerVisible] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [focusedField, setFocusedField] = useState<string | null>(null);
  const [verificationId, setVerificationId] = useState('');
  const [maskedPhone, setMaskedPhone] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [isResending, setIsResending] = useState(false);
  const [showSuccess, setShowSuccess] = useState(false);
  const [isNewUser, setIsNewUser] = useState(false);
  const [connectAddress, setConnectAddress] = useState('');
  const [otpArray, setOtpArray] = useState(['', '', '', '', '', '']);
  const otpInputs = useRef<Array<React.ElementRef<typeof TextInput> | null>>([]);
  const boxAnims = useRef(Array(6).fill(0).map(() => new Animated.Value(0))).current;
  const [expirationTimestamp, setExpirationTimestamp] = useState<number | null>(null);
  const [timeLeft, setTimeLeft] = useState<number>(0);
  const [resendAvailableAt, setResendAvailableAt] = useState<number | null>(null);
  const [resendWaitLeft, setResendWaitLeft] = useState<number>(0);
  const [resendCount, setResendCount] = useState(0);
  const [isAnimating, setIsAnimating] = useState(false);
  const [otpBypassed, setOtpBypassed] = useState(false);
  const keyboardOffset = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const showSub = Keyboard.addListener(showEvent, e => {
      Animated.timing(keyboardOffset, {
        toValue: e.endCoordinates.height,
        duration: Platform.OS === 'ios' ? e.duration || 250 : 220,
        easing: Easing.out(Easing.cubic), useNativeDriver: false,
      }).start();
    });
    const hideSub = Keyboard.addListener(hideEvent, e => {
      Animated.timing(keyboardOffset, {
        toValue: 0,
        duration: Platform.OS === 'ios' ? e?.duration || 220 : 180,
        easing: Easing.out(Easing.cubic), useNativeDriver: false,
      }).start();
    });
    return () => { showSub.remove(); hideSub.remove(); };
  }, [keyboardOffset]);

  const otp = otpArray.join('');
  const isPhoneValid = new RegExp(`^\\d{${PHONE_LENGTH}}$`).test(phone);
  const isContinueEnabled = isPhoneValid && !isLoading;
  const showPhoneButtonDisabled = !isPhoneValid && !isLoading;

  const openExternalLink = useCallback(async (url: string) => {
    try { await Linking.openURL(url); }
    catch { Alert.alert('Error', 'Unable to open the link right now.'); }
  }, []);

  const clearError = useCallback((field: string) => {
    setErrors(prev => {
      if (!prev[field]) return prev;
      const next = { ...prev }; delete next[field]; return next;
    });
  }, []);

  const onChangePhone = useCallback((t: string) => {
    setPhone(t.replace(/[^0-9]/g, '').slice(0, PHONE_LENGTH));
    clearError('phone');
  }, [clearError]);

  useEffect(() => {
    if (!expirationTimestamp) return;
    const tick = () => {
      const remaining = Math.max(0, Math.ceil((expirationTimestamp - Date.now()) / 1000));
      setTimeLeft(remaining);
      if (resendAvailableAt) {
        setResendWaitLeft(Math.max(0, Math.ceil((resendAvailableAt - Date.now()) / 1000)));
      }
      return remaining;
    };
    tick();
    const interval = setInterval(() => { if (tick() <= 0) clearInterval(interval); }, 1000);
    return () => clearInterval(interval);
  }, [expirationTimestamp, resendAvailableAt]);

  const formatTime = (seconds: number): string => {
    const m = Math.floor(seconds / 60);
    const s = seconds % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  const isOtpExpired = timeLeft <= 0 && expirationTimestamp !== null;
  const canResend = !isOtpExpired && resendCount === 0 && resendWaitLeft <= 0 &&
    !!verificationId && !isResending && !isAnimating && !isLoading;
  const isOtpButtonLoading = isLoading || isAnimating;
  const showOtpButtonDisabled = !isOtpButtonLoading && (isOtpExpired || otp.length < 6);

  const renderButtonLoading = (label: string) => (
    <View style={styles.buttonLoadingRow}>
      <ActivityIndicator size="small" color="#FFFFFF" />
      <Text style={styles.primaryButtonText}>{label}</Text>
    </View>
  );

  const handleBrowseHome = () => {
    setShowSuccess(false);
    navigation.reset({ index: 0, routes: [{ name: 'Home' }] });
  };

  const renderSuccessModal = () => (
    <Modal visible={showSuccess} transparent animationType="slide" onRequestClose={handleBrowseHome}>
      <View style={styles.successOverlay}>
        <View style={styles.successSheet}>
          <LottieView source={successAnimation} autoPlay loop={false} style={styles.successLottie} />
          <Text style={styles.successTitle}>Successful!</Text>
          <Text style={styles.successSubtitle}>
            {isNewUser ? 'Your TizzyOS account is created successfully\nand ready now.' : 'Welcome back!\nYou are logged in successfully.'}
          </Text>
          {!!connectAddress && (
            <Text style={styles.successConnectAddress}>Your Connect Address: {connectAddress}</Text>
          )}
          <TouchableOpacity style={styles.browseHomeButton} onPress={handleBrowseHome} activeOpacity={0.75}>
            <Text style={styles.browseHomeButtonText}>Browse Home</Text>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );

  const renderBrandFooter = () => (
    <View style={styles.brandFooter}>
      <View style={styles.brandRow}>
        <Image source={require('../../../assets/images/tizzyos.png')} style={styles.brandLogo} resizeMode="contain" />
        <Text style={styles.brandName}>TizzyOS</Text>
      </View>
    </View>
  );

  const playWrongOtpAnimation = () => {
    setIsAnimating(true);
    const animations = boxAnims.map((anim, index) =>
      Animated.sequence([
        Animated.delay((5 - index) * 100),
        Animated.timing(anim, { toValue: -150, duration: 400, easing: Easing.out(Easing.ease), useNativeDriver: true }),
      ]),
    );
    Animated.parallel(animations).start(() => {
      setOtpArray(['', '', '', '', '', '']);
      boxAnims.forEach(anim => anim.setValue(0));
      setIsAnimating(false);
      setErrors(prev => ({ ...prev, otp: 'Invalid OTP. Please try again.' }));
      otpInputs.current[0]?.focus();
    });
  };

  const playSuccessOtpAnimation = () => {
    setIsAnimating(true);
    const animations = boxAnims.map((anim, index) =>
      Animated.sequence([
        Animated.delay(index * 100),
        Animated.timing(anim, { toValue: 150, duration: 300, easing: Easing.out(Easing.ease), useNativeDriver: true }),
      ]),
    );
    Animated.parallel(animations).start(() => { setIsAnimating(false); setShowSuccess(true); });
  };

  const handleOtpChange = (text: string, index: number) => {
    if (isAnimating) return;
    const cleaned = text.replace(/[^0-9]/g, '');
    if (cleaned.length > 1) {
      const pasted = cleaned.slice(0, 6).split('');
      setOtpArray(prev => {
        const next = [...prev];
        pasted.forEach((d, i) => { if (index + i < 6) next[index + i] = d; });
        return next;
      });
      clearError('otp');
      otpInputs.current[Math.min(index + pasted.length, 5)]?.focus();
      return;
    }
    setOtpArray(prev => { const next = [...prev]; next[index] = cleaned; return next; });
    clearError('otp');
    if (cleaned && index < 5) otpInputs.current[index + 1]?.focus();
  };

  const handleOtpKeyPress = (e: any, index: number) => {
    if (e.nativeEvent.key === 'Backspace' && !otpArray[index] && index > 0) {
      otpInputs.current[index - 1]?.focus();
    }
  };

  const completeBypassVerify = async (vId: string) => {
    if (!vId) return;
    setIsLoading(true);
    setErrors({});
    try {
      const res = await verifyOtp({ verificationId: vId, code: DEV_BYPASS_CODE });
      setIsNewUser(!!res.isNewUser);
      setConnectAddress(res.isNewUser ? res.user?.connectAddress ?? '' : '');
      playSuccessOtpAnimation();
    } catch (err) {
      setOtpBypassed(false);
      playWrongOtpAnimation();
    } finally {
      setIsLoading(false);
    }
  };

  const startOtpSession = (res: {
    verificationId?: string | null;
    phone?: string | null;
    expiresInSeconds?: number;
    otpBypassed?: boolean;
  }) => {
    if (!res.verificationId) throw new Error('Verification ID not received');
    const expiresIn = res.expiresInSeconds ?? 240;
    const bypass = res.otpBypassed === true;

    setVerificationId(res.verificationId);
    setMaskedPhone(res.phone ?? '');
    setExpirationTimestamp(Date.now() + expiresIn * 1000);
    setTimeLeft(expiresIn);
    setResendAvailableAt(Date.now() + RESEND_DELAY_SECONDS * 1000);
    setResendWaitLeft(RESEND_DELAY_SECONDS);
    setResendCount(0);
    setOtpArray(['', '', '', '', '', '']);
    boxAnims.forEach(anim => anim.setValue(0));
    setErrors({});
    setOtpBypassed(bypass);
    setStep('otp');

    if (bypass) {
      // Dev-only: backend skipped Twilio. Auto-submit placeholder code.
      setTimeout(() => {
        void completeBypassVerify(res.verificationId as string);
      }, 50);
    }
  };

  const handleSendOtp = async () => {
    if (isLoading) return;
    Keyboard.dismiss();
    if (!isPhoneValid) { setErrors({ phone: 'Enter exact 10-digit phone number' }); return; }
    setIsLoading(true);
    try {
      // No app, no tizzyosRoles. Backend fixes TIZZYOS + SELLER.
      const res = await sendOtp({ phone: `+${callingCode}${phone}` });
      startOtpSession(res);
    } catch (err) {
      Alert.alert('Error', err instanceof ApiError ? err.message : 'Something went wrong.');
    } finally { setIsLoading(false); }
  };

  const handleVerifyOtp = async () => {
    if (isLoading || isAnimating) return;
    if (isOtpExpired) { Alert.alert('OTP Expired', 'Please request a new OTP to continue.'); return; }
    if (!/^\d{6}$/.test(otp)) { setErrors({ otp: 'Enter valid 6-digit OTP' }); return; }
    Keyboard.dismiss();
    setIsLoading(true);
    setErrors({});
    try {
      // Tokens are saved inside the auth slice.
      const res = await verifyOtp({ verificationId, code: otp });
      setIsNewUser(!!res.isNewUser);
      setConnectAddress(res.isNewUser ? res.user?.connectAddress ?? '' : '');
      playSuccessOtpAnimation();
    } catch (err) { playWrongOtpAnimation(); }
    finally { setIsLoading(false); }
  };

  const handleResendOtp = async () => {
    if (!canResend) return;
    Keyboard.dismiss();
    setIsResending(true);
    clearError('otp');
    try {
      const res = await resendOtp({ verificationId });
      if (res.verificationId) setVerificationId(res.verificationId);
      if (res.phone) setMaskedPhone(res.phone);
      const expiresIn = res.expiresInSeconds ?? 240;
      setExpirationTimestamp(Date.now() + expiresIn * 1000);
      setTimeLeft(expiresIn);
      setResendCount(1);
      setOtpArray(['', '', '', '', '', '']);
      boxAnims.forEach(anim => anim.setValue(0));
      otpInputs.current[0]?.focus();
      Alert.alert('OTP Sent', res.message || 'A new OTP has been sent.');
    } catch (err) {
      Alert.alert('Resend Failed', err instanceof ApiError ? err.message : 'Unable to resend OTP.');
    } finally { setIsResending(false); }
  };

  const handleRequestNewOtp = async () => {
    if (isLoading) return;
    Keyboard.dismiss();
    setIsLoading(true);
    try {
      const res = await sendOtp({ phone: `+${callingCode}${phone}` });
      startOtpSession(res);
      Alert.alert('OTP Sent', res.message || 'A new OTP has been sent.');
    } catch (err) {
      Alert.alert('Error', err instanceof ApiError ? err.message : 'Unable to send OTP.');
    } finally { setIsLoading(false); }
  };

  const goBackToPhone = () => {
    Keyboard.dismiss();
    setStep('phone');
    setOtpArray(['', '', '', '', '', '']);
    boxAnims.forEach(a => a.setValue(0));
    setOtpBypassed(false);
    setErrors({});
  };

  const getInputStyle = (fieldName: string) => [
    styles.inputContainer,
    focusedField === fieldName ? styles.inputContainerFocused : null,
    errors[fieldName] ? styles.inputContainerError : null,
  ];

  if (step === 'otp') {
    return (
      <View style={styles.mainContainer}>
        <StatusBar barStyle="dark-content" />
        <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
          <ScrollView contentContainerStyle={styles.otpScrollContainer} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
            <TouchableOpacity style={styles.backCircle} onPress={goBackToPhone} disabled={isAnimating} activeOpacity={0.7}>
              <Icon name="arrow-left" size={18} color="#111827" />
            </TouchableOpacity>
            <View style={styles.headerContent}>
              <Text style={styles.title}>Verify your number</Text>
              <Text style={styles.subtitle}>
                {otpBypassed
                  ? 'Development bypass active. Signing you in…'
                  : `Enter the 6-digit code we sent to ${maskedPhone || `+${callingCode} ${phone}`}.`}
              </Text>
            </View>
            <View style={styles.otpRow}>
              {otpArray.map((digit, index) => (
                <Animated.View
                  key={index}
                  style={[
                    styles.otpBox,
                    digit ? styles.otpBoxFilled : null,
                    errors.otp ? styles.otpBoxError : null,
                    {
                      transform: [
                        { translateY: boxAnims[index].interpolate({ inputRange: [-150, 0, 150], outputRange: [-150, 0, 150], extrapolate: 'clamp' }) },
                        { translateX: boxAnims[index].interpolate({ inputRange: [-150, 0, 150], outputRange: [0, 0, 150], extrapolate: 'clamp' }) },
                      ],
                      opacity: boxAnims[index].interpolate({ inputRange: [-150, -100, 0, 100, 150], outputRange: [0, 1, 1, 1, 0], extrapolate: 'clamp' }),
                    },
                  ]}>
                  <TextInput
                    ref={ref => { otpInputs.current[index] = ref; }}
                    style={styles.otpInput}
                    value={digit}
                    onChangeText={text => handleOtpChange(text, index)}
                    onKeyPress={e => handleOtpKeyPress(e, index)}
                    keyboardType="number-pad"
                    maxLength={6}
                    selectTextOnFocus
                    autoFocus={index === 0 && !otpBypassed}
                    autoCorrect={false}
                    autoComplete="sms-otp"
                    textContentType="oneTimeCode"
                    editable={!isOtpExpired && !isAnimating && !otpBypassed}
                  />
                </Animated.View>
              ))}
            </View>
            {errors.otp ? <Text style={styles.errorText}>{errors.otp}</Text> : null}
            <View style={styles.timerRow}>
              {isOtpExpired
                ? <Text style={styles.timerExpiredText}>OTP has expired</Text>
                : <Text style={styles.timerText}>OTP expires in {formatTime(timeLeft)}</Text>}
            </View>
            {!isOtpExpired && resendCount === 0 && !otpBypassed && (
              <TouchableOpacity style={[styles.resendButton, !canResend && styles.resendButtonDisabled]} onPress={handleResendOtp} disabled={!canResend} activeOpacity={0.7}>
                {isResending ? (
                  <View style={styles.resendLoadingRow}>
                    <ActivityIndicator size="small" color={primaryColor} />
                    <Text style={styles.resendButtonText}>Sending...</Text>
                  </View>
                ) : (
                  <Text style={styles.resendButtonText}>{resendWaitLeft > 0 ? `Resend OTP in ${resendWaitLeft}s` : 'Resend OTP'}</Text>
                )}
              </TouchableOpacity>
            )}
            {isOtpExpired && !otpBypassed && (
              <TouchableOpacity style={[styles.resendButton, isLoading && styles.resendButtonDisabled]} onPress={handleRequestNewOtp} disabled={isLoading} activeOpacity={0.7}>
                {isLoading ? (
                  <View style={styles.resendLoadingRow}>
                    <ActivityIndicator size="small" color={primaryColor} />
                    <Text style={styles.resendButtonText}>Sending...</Text>
                  </View>
                ) : <Text style={styles.resendButtonText}>Request new OTP</Text>}
              </TouchableOpacity>
            )}
          </ScrollView>
          <Animated.View style={[styles.footerContainer, { paddingBottom: keyboardOffset }]}>
            <TouchableOpacity
              style={[styles.primaryButton, (showOtpButtonDisabled || otpBypassed) && styles.primaryButtonDisabled, (isOtpButtonLoading || otpBypassed) && styles.primaryButtonLoading]}
              onPress={handleVerifyOtp}
              disabled={isOtpButtonLoading || isOtpExpired || otp.length < 6 || otpBypassed}
              activeOpacity={0.8}>
              {(isOtpButtonLoading || otpBypassed) ? renderButtonLoading('Verifying...') : (
                <Text style={[styles.primaryButtonText, showOtpButtonDisabled && styles.primaryButtonTextDisabled]}>Next</Text>
              )}
            </TouchableOpacity>
            <View style={styles.loginRedirectRow}>
              <Text style={styles.loginRedirectText}>Wrong number? </Text>
              <TouchableOpacity onPress={goBackToPhone} disabled={otpBypassed} activeOpacity={0.7}>
                <Text style={styles.loginRedirectLink}>Edit number</Text>
              </TouchableOpacity>
            </View>
            {renderBrandFooter()}
          </Animated.View>
        </SafeAreaView>
        {renderSuccessModal()}
      </View>
    );
  }

  return (
    <View style={styles.rootContainer}>
      <StatusBar barStyle="dark-content" />
      <SafeAreaView style={styles.heroSafeArea} edges={['top']}>
        <View style={styles.heroContainer}>
          <View style={styles.heroSvgRow}>
            <View style={styles.svgColumnLeft}>
              <View style={styles.svgFirst}>
                <ProudDriverSvg width={128} height={114} />
              </View>
              <View style={styles.svgSecond}>
                <TravelingSvg width={128} height={116} />
              </View>
            </View>
            <View style={styles.svgColumnRight}>
              <View style={styles.svgThird}>
                <VisualDataSvg width={102} height={88} />
              </View>
              <View style={styles.svgFourth}>
                <DeliveryTruckSvg width={112} height={101} />
              </View>
            </View>
          </View>
        </View>
      </SafeAreaView>

      <View style={styles.sheetCard}>
        <ScrollView contentContainerStyle={styles.sheetScroll} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
          <Text style={styles.sheetTitle}>What's your number?</Text>
          <View style={getInputStyle('phone')}>
            <CountryPicker
              countryCode={countryCode}
              withFilter withFlag withCallingCode withEmoji
              visible={isCountryPickerVisible}
              onSelect={(country: Country) => {
                setCountryCode(country.cca2);
                setCallingCode(country.callingCode?.[0] ?? '91');
                setIsCountryPickerVisible(false);
              }}
              onClose={() => setIsCountryPickerVisible(false)}
              containerButtonStyle={styles.countryPickerButton}
            />
            <TouchableOpacity style={styles.countryPickerTrigger} onPress={() => setIsCountryPickerVisible(true)} activeOpacity={0.7}>
              <Text style={styles.countryCodeText}>+{callingCode}</Text>
              <Icon name="chevron-down" size={15} color="#374151" />
            </TouchableOpacity>
            <TextInput
              style={styles.input}
              placeholder="0000000000"
              placeholderTextColor="#6B7280"
              keyboardType="number-pad"
              value={phone}
              onChangeText={onChangePhone}
              onFocus={() => setFocusedField('phone')}
              onBlur={() => setFocusedField(null)}
              autoCorrect={false}
              autoComplete="tel"
              textContentType="telephoneNumber"
              maxLength={PHONE_LENGTH}
              returnKeyType="done"
              onSubmitEditing={handleSendOtp}
              editable={!isLoading}
            />
          </View>
          {errors.phone ? <Text style={styles.errorText}>{errors.phone}</Text> : null}
        </ScrollView>

        <Animated.View style={[styles.footerAnimatedWrap, { marginBottom: keyboardOffset }]}>
          <SafeAreaView edges={['bottom']} style={styles.footerContainer}>
            <Text style={styles.termsText}>
              By continuing, you confirm that you are 18 years of age and agree to the{' '}
              <Text style={styles.termsLink} onPress={() => openExternalLink(TERMS_URL)}>Terms & Conditions</Text>{' '}
              and{' '}
              <Text style={styles.termsLink} onPress={() => openExternalLink(PRIVACY_URL)}>Privacy Policy</Text>
            </Text>
            <TouchableOpacity
              style={[styles.primaryButton, showPhoneButtonDisabled && styles.primaryButtonDisabled, isLoading && styles.primaryButtonLoading]}
              onPress={handleSendOtp}
              disabled={!isContinueEnabled}
              activeOpacity={0.85}>
              {isLoading ? renderButtonLoading('Sending OTP...') : (
                <Text style={[styles.primaryButtonText, showPhoneButtonDisabled && styles.primaryButtonTextDisabled]}>Next</Text>
              )}
            </TouchableOpacity>
            {renderBrandFooter()}
          </SafeAreaView>
        </Animated.View>
      </View>
      {renderSuccessModal()}
    </View>
  );
}

const styles = StyleSheet.create({
  rootContainer: { flex: 1, backgroundColor: heroBg },
  mainContainer: { flex: 1, backgroundColor },
  safeArea: { flex: 1 },
  heroSafeArea: { backgroundColor: heroBg },
  heroContainer: { backgroundColor: heroBg, paddingHorizontal: 4, paddingTop: 0, paddingBottom: 0, overflow: 'hidden' },
  heroSvgRow: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between' },
  svgColumnLeft: { flex: 1, alignItems: 'center', marginTop: 6 },
  svgColumnRight: { flex: 1, alignItems: 'center', marginTop: -22 },
  svgFirst: { marginLeft: -10 },
  svgSecond: { marginTop: -38, marginLeft: 2 },
  svgThird: { marginLeft: -8, marginTop: 26 },
  svgFourth: { marginTop: -2, marginRight: 2 },
  sheetCard: { flex: 1, backgroundColor: '#FFFFFF', overflow: 'hidden' },
  sheetScroll: { flexGrow: 1, paddingHorizontal: 18, paddingTop: 14, paddingBottom: 12 },
  sheetTitle: { fontSize: 19, fontWeight: '700', color: '#111827', letterSpacing: -0.3, marginBottom: 12 },
  inputContainer: { flexDirection: 'row', alignItems: 'center', backgroundColor: fieldColor, borderWidth: 1.2, borderColor, borderRadius: 10, paddingHorizontal: 14, height: 48 },
  inputContainerFocused: { borderColor: primaryColor },
  inputContainerError: { backgroundColor: '#FFF5F5', borderColor: '#FCA5A5' },
  countryPickerButton: { width: 0, height: 0 },
  countryPickerTrigger: { flexDirection: 'row', alignItems: 'center', gap: 4, marginRight: 10 },
  countryCodeText: { fontSize: 16, fontWeight: '700', color: '#111827', letterSpacing: -0.2 },
  input: { flex: 1, fontSize: 16, fontWeight: '400', color: '#111827', letterSpacing: 0.4, paddingVertical: 0, includeFontPadding: false, textAlignVertical: 'center' },
  errorText: { color: errorColor, fontSize: 12, fontWeight: '500', marginTop: 5, marginLeft: 2 },
  footerAnimatedWrap: { backgroundColor: '#FFFFFF' },
  footerContainer: { paddingHorizontal: 18, paddingTop: 8, paddingBottom: 12, backgroundColor: '#FFFFFF' },
  termsText: { textAlign: 'center', fontSize: 12, fontWeight: '400', color: '#4B5563', lineHeight: 17, paddingHorizontal: 6, marginBottom: 12 },
  termsLink: { color: primaryColor, fontWeight: '600' },
  primaryButton: { height: 48, borderRadius: 24, justifyContent: 'center', alignItems: 'center', backgroundColor: primaryColor },
  primaryButtonDisabled: { backgroundColor: disabledButtonBg },
  primaryButtonLoading: { backgroundColor: primaryColor, opacity: 0.92 },
  primaryButtonText: { color: '#FFFFFF', fontSize: 15, fontWeight: '600', letterSpacing: -0.1 },
  primaryButtonTextDisabled: { color: disabledButtonText },
  buttonLoadingRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10 },
  brandFooter: { marginTop: 14, alignItems: 'center', justifyContent: 'center' },
  brandRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
  brandLogo: { width: 22, height: 22 },
  brandName: { fontSize: 15, fontWeight: '700', color: '#111827', letterSpacing: -0.2 },
  otpScrollContainer: { flexGrow: 1, paddingHorizontal: 18, paddingTop: Platform.OS === 'android' ? 24 : 10, paddingBottom: 18 },
  backCircle: { width: 36, height: 36, borderRadius: 18, backgroundColor: '#F3F4F6', borderWidth: 1, borderColor: '#E5E7EB', justifyContent: 'center', alignItems: 'center', marginBottom: 18 },
  headerContent: { marginBottom: 18 },
  title: { fontSize: 21, fontWeight: '700', color: '#111827', marginBottom: 6, letterSpacing: -0.3 },
  subtitle: { fontSize: 13, color: '#4B5563', lineHeight: 18 },
  otpRow: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 6, marginBottom: 6, gap: 8 },
  otpBox: { flex: 1, height: 50, borderRadius: 10, backgroundColor: '#FFFFFF', borderWidth: 1.2, borderColor, justifyContent: 'center', alignItems: 'center' },
  otpBoxFilled: { borderColor: primaryColor },
  otpBoxError: { backgroundColor: '#FFF5F5', borderColor: '#FCA5A5' },
  otpInput: { fontSize: 20, fontWeight: '700', color: '#111827', textAlign: 'center', width: '100%', paddingVertical: 0, includeFontPadding: false, textAlignVertical: 'center' },
  timerRow: { alignItems: 'center', marginTop: 12 },
  timerText: { fontSize: 12.5, color: '#6B7280' },
  timerExpiredText: { fontSize: 12.5, fontWeight: '600', color: errorColor },
  resendButton: { alignItems: 'center', marginTop: 10, paddingVertical: 6 },
  resendButtonDisabled: { opacity: 0.55 },
  resendButtonText: { fontSize: 12.5, fontWeight: '700', color: primaryColor },
  resendLoadingRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  loginRedirectRow: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', marginTop: 14 },
  loginRedirectText: { fontSize: 12.5, color: '#6B7280' },
  loginRedirectLink: { fontSize: 12.5, fontWeight: '700', color: primaryColor },
  successOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.38)', justifyContent: 'flex-end' },
  successSheet: { backgroundColor: '#FFFFFF', borderTopLeftRadius: 24, borderTopRightRadius: 24, paddingHorizontal: 20, paddingTop: 22, paddingBottom: 28, alignItems: 'center' },
  successLottie: { width: 130, height: 130 },
  successTitle: { fontSize: 20, fontWeight: '700', color: '#111827', marginTop: 4, marginBottom: 8 },
  successSubtitle: { fontSize: 13, color: '#374151', lineHeight: 19, textAlign: 'center' },
  successConnectAddress: { fontSize: 12.5, fontWeight: '600', color: primaryColor, textAlign: 'center', marginTop: 10 },
  browseHomeButton: { width: '100%', height: 48, borderRadius: 24, backgroundColor: '#111827', justifyContent: 'center', alignItems: 'center', marginTop: 20 },
  browseHomeButtonText: { color: '#FFFFFF', fontSize: 14.5, fontWeight: '600' },
});