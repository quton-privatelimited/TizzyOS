import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  StyleSheet,
  LayoutAnimation,
  StatusBar,
  Modal,
  Pressable,
  Animated,
  Easing,
  StyleProp,
  ViewStyle,
  Platform,
  Image,
} from 'react-native';
import Icon from 'react-native-vector-icons/Ionicons';
import { useNavigation, NavigationProp } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { SvgXml } from 'react-native-svg';
import { Style, Avatar } from '@dicebear/core';
import personasDefinition from '@dicebear/styles/personas.json';
import BottomNavigation from '../../home/BottomNavigation';
import { me } from '../../../../api/features/public/authPublicSlice';

// ============================================================
// structuredClone polyfill (DiceBear v11 internally uses it)
// ============================================================
if (typeof (globalThis as any).structuredClone !== 'function') {
  (globalThis as any).structuredClone = (value: any) => {
    if (value === undefined) return undefined;
    return JSON.parse(JSON.stringify(value));
  };
}

// ============================================================
// TYPES
// ============================================================
type TizzyOSRole = 'SELLER' | 'FWS' | 'SHIPPING' | 'CAB' | 'RENT';

type RootStackParamList = {
  ApplySeller: undefined;
  ProductListing: { shouldRequestLocation: boolean };
  MyProducts: undefined;
  SellerEarnings: undefined;
  SellerOrders: undefined;
  ProtectionPlans: undefined;
  SellerReviews: undefined;
  ApplyFWS: undefined;
  FWSScannedOrders: undefined;
  HandoverScanner: undefined;
  VerifyForDispatch: undefined;
  CreateEmployee: undefined;
  EmployeeList: undefined;
  ApplyShipping: undefined;
  AddShipment: undefined;
  MyShipments: undefined;
  Tracking: undefined;
  ShippingOrders: undefined;
  ShippingReviews: undefined;
  DriverRegistration: undefined;
  MyRides: undefined;
  DriverEarnings: undefined;
  DriverAvailability: undefined;
  Home: undefined;
  Login: undefined;
  Profile: undefined;
  [key: string]: undefined | object;
};

interface MenuItem {
  segment: string;
  title: string;
  subtitle: string;
  iconName: string;
  iconColor: string;
}
interface MenuGroup { title: string; items: MenuItem[]; }
interface MenuSection {
  segment: string;
  title: string;
  iconName: string;
  iconColor: string;
  role: TizzyOSRole;
  apply?: MenuItem;
  groups: MenuGroup[];
}

// ============================================================
// CONSTANTS
// ============================================================
const PRIMARY = '#2563EB';
const PRIMARY_DARK = '#1D4ED8';
const PRIMARY_LIGHT = '#EFF6FF';
const BG_COLOR = '#F8FAFC';
const TEXT_DARK = '#0F172A';
const TEXT_MUTED = '#64748B';
const BORDER_COLOR = '#E2E8F0';
const H_PAD = 20;

const ALL_ROLES: TizzyOSRole[] = ['SELLER', 'FWS', 'SHIPPING', 'CAB', 'RENT'];
const ROLE_LABELS: Record<TizzyOSRole, string> = {
  SELLER: 'Seller', FWS: 'FWS', SHIPPING: 'Shipping', CAB: 'Cab', RENT: 'Rent',
};
const ROLE_ICONS: Record<TizzyOSRole, string> = {
  SELLER: 'storefront-outline', FWS: 'business-outline', SHIPPING: 'cube-outline', CAB: 'car-sport-outline', RENT: 'home-outline',
};
const APPLY_ROUTES: Partial<Record<TizzyOSRole, string>> = {
  SELLER: 'ApplySeller', FWS: 'ApplyFWS', SHIPPING: 'ApplyShipping', CAB: 'DriverRegistration',
};

const getColors = (isDark: boolean) => ({
  bg: isDark ? '#0F172A' : BG_COLOR,
  card: isDark ? '#1E293B' : '#FFFFFF',
  textPrimary: isDark ? '#F8FAFC' : TEXT_DARK,
  textSecondary: isDark ? '#94A3B8' : '#475569',
  textMuted: isDark ? '#64748B' : TEXT_MUTED,
  border: isDark ? '#334155' : BORDER_COLOR,
  skeleton: isDark ? '#334155' : '#E2E8F0',
  iconBg: isDark ? '#334155' : '#F1F5F9',
});
type Colors = ReturnType<typeof getColors>;

// ============================================================
// DICEBEAR AVATAR COMPONENT - personas style (human face)
// Same pattern as ProfileTab - offline, no URL
// ============================================================
interface DiceBearAvatarProps {
  seed: string;
  size?: number;
  backgroundColor?: string;
  radius?: number;
  borderColor?: string;
  borderWidth?: number;
}

const DiceBearAvatar: React.FC<DiceBearAvatarProps> = ({
  seed,
  size = 48,
  backgroundColor = '#EFF6FF',
  radius = size / 2,
  borderColor,
  borderWidth = 0,
}) => {
  const svg = useMemo(() => {
    try {
      const style = new Style(personasDefinition as any);
      const avatar = new Avatar(style, {
        seed: seed || 'TizzyOS',
        size,
        hairVariant: [
          'bobBangs', 'bobCut', 'bunUndercut', 'buzzcut', 'curly', 'curlyBun',
          'curlyHighTop', 'extraLong', 'fade', 'long', 'mohawk', 'pigtails',
          'shortCombover', 'shortComboverChops', 'sideShave', 'straightBun',
        ],
        hairColor: [
          '#1a1212', '#2c1e13', '#362c47', '#4a2c14', '#6b4423',
          '#6c4545', '#8d5a2b', '#e15c66', '#e16381', '#f27d65', '#f29c65',
        ],
        facialHairProbability: 0,
        eyesVariant: ['happy', 'open', 'wink', 'sleep'],
        mouthVariant: ['bigSmile', 'smile', 'smirk', 'lips', 'surprise'],
        noseVariant: ['mediumRound', 'smallRound'],
      });
      return avatar.toString();
    } catch (e) {
      if (__DEV__) console.warn('[DiceBearAvatar]', e);
      return '';
    }
  }, [seed, size]);

  if (!svg) {
    return (
      <View
        style={{
          width: size,
          height: size,
          borderRadius: radius,
          backgroundColor,
          alignItems: 'center',
          justifyContent: 'center',
          borderColor,
          borderWidth,
        }}
      >
        <Text style={{ color: PRIMARY, fontWeight: '800', fontSize: size * 0.4 }}>
          {(seed || 'T').charAt(0).toUpperCase()}
        </Text>
      </View>
    );
  }

  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: radius,
        backgroundColor,
        overflow: 'hidden',
        borderColor,
        borderWidth,
      }}
    >
      <SvgXml xml={svg} width={size} height={size} />
    </View>
  );
};

// ============================================================
// HELPERS
// ============================================================
const getImageUrl = (image?: string): string => {
  if (!image) return '';
  if (image.startsWith('http://') || image.startsWith('https://')) return image;
  return '';
};

// ============================================================
// ROLE MENUS
// ============================================================
const SELLER_MENU: MenuSection = {
  segment: 'seller', title: 'Seller Dashboard', iconName: 'storefront-outline', iconColor: '#8B5CF6', role: 'SELLER',
  apply: { segment: 'apply-seller', title: 'Apply for Seller ID', subtitle: 'Register as a seller', iconName: 'person-add-outline', iconColor: '#8B5CF6' },
  groups: [
    { title: 'Products', items: [
      { segment: 'add-product', title: 'Add Products', subtitle: 'List a new product', iconName: 'add-circle-outline', iconColor: '#10B981' },
      { segment: 'products', title: 'My Products', subtitle: 'View and edit your listings', iconName: 'cube-outline', iconColor: '#F59E0B' },
    ]},
    { title: 'Orders & Money', items: [
      { segment: 'seller-orders', title: 'Orders & Sales', subtitle: 'Track orders and sales', iconName: 'cart-outline', iconColor: '#EF4444' },
      { segment: 'payout-portal', title: 'Payout Portal', subtitle: 'Earnings and payouts', iconName: 'wallet-outline', iconColor: '#10B981' },
    ]},
  ],
};
const FWS_MENU: MenuSection = {
  segment: 'fws', title: 'FWS Management', iconName: 'business-outline', iconColor: '#10B981', role: 'FWS',
  apply: { segment: 'apply-fws', title: 'Apply for FWS', subtitle: 'Register your FWS', iconName: 'person-add-outline', iconColor: '#10B981' },
  groups: [
    { title: 'Scan & Dispatch', items: [
      { segment: 'handover-scanner', title: 'Handover Scanner', subtitle: 'Scan parcels on handover', iconName: 'qr-code-outline', iconColor: '#6366F1' },
      { segment: 'verifyqr-andmarkready-fordispatch', title: 'Verify for Dispatch', subtitle: 'Verify QR, mark ready to dispatch', iconName: 'checkmark-done-outline', iconColor: '#10B981' },
      { segment: 'fws-scanned-orders', title: 'Scanned Orders', subtitle: 'Orders scanned at your FWS', iconName: 'cart-outline', iconColor: '#EF4444' },
    ]},
    { title: 'Team', items: [
      { segment: 'create-employee', title: 'Create Employee', subtitle: 'Add a team member', iconName: 'person-add-outline', iconColor: '#8B5CF6' },
      { segment: 'employee-list', title: 'All Employees', subtitle: 'Manage your employees', iconName: 'people-outline', iconColor: '#8B5CF6' },
    ]},
  ],
};
const SHIPPING_MENU: MenuSection = {
  segment: 'shipping', title: 'Shippings Management', iconName: 'grid-outline', iconColor: '#4F46E5', role: 'SHIPPING',
  apply: { segment: 'apply-shipping', title: 'Apply for Shipping', subtitle: 'Register as a shipper', iconName: 'person-add-outline', iconColor: '#4F46E5' },
  groups: [
    { title: 'Shipments', items: [
      { segment: 'shipments', title: 'My Shipments', subtitle: 'All your shipments', iconName: 'cube-outline', iconColor: '#F59E0B' },
      { segment: 'shipping-orders', title: 'Orders Tracking', subtitle: 'Track order deliveries', iconName: 'cart-outline', iconColor: '#EF4444' },
    ]},
  ],
};
const CAB_MENU: MenuSection = {
  segment: 'driver', title: 'Driver Management', iconName: 'car-sport-outline', iconColor: '#4F46E5', role: 'CAB',
  apply: { segment: 'driver-registration', title: 'Apply for Driver', subtitle: 'Register as a driver', iconName: 'person-add-outline', iconColor: '#4F46E5' },
  groups: [
    { title: 'Driving', items: [
      { segment: 'driver-availability', title: 'Driver Availability', subtitle: 'Go online or offline', iconName: 'radio-button-on-outline', iconColor: '#8B5CF6' },
      { segment: 'my-rides', title: 'My Rides', subtitle: 'Your ride history', iconName: 'car-outline', iconColor: '#10B981' },
    ]},
    { title: 'Earnings', items: [
      { segment: 'earnings', title: 'My Earnings', subtitle: 'Your ride earnings', iconName: 'wallet-outline', iconColor: '#F59E0B' },
    ]},
  ],
};
const RENT_MENU: MenuSection = {
  segment: 'rent', title: 'Rental Management', iconName: 'home-outline', iconColor: '#EC4899', role: 'RENT',
  apply: { segment: 'rent-apply', title: 'Apply for Rent', subtitle: 'Register as a host', iconName: 'person-add-outline', iconColor: '#EC4899' },
  groups: [
    { title: 'Rentals', items: [
      { segment: 'rent-listings', title: 'My Listings', subtitle: 'Your rental listings', iconName: 'list-outline', iconColor: '#F59E0B' },
      { segment: 'rent-bookings', title: 'Bookings', subtitle: 'Upcoming bookings', iconName: 'calendar-outline', iconColor: '#EF4444' },
    ]},
  ],
};
const ROLE_MENU_MAP: Record<TizzyOSRole, MenuSection> = {
  SELLER: SELLER_MENU, FWS: FWS_MENU, SHIPPING: SHIPPING_MENU, CAB: CAB_MENU, RENT: RENT_MENU,
};

// ============================================================
// THEME + SKELETON
// ============================================================
const useTheme = () => { const [isDark] = useState(false); return { isDark }; };

interface BoneProps { w?: number | `${number}%`; h: number; r?: number; color: string; style?: StyleProp<ViewStyle>; }
const Bone = ({ w, h, r = 8, color, style }: BoneProps) => (
  <View style={[{ width: w, height: h, borderRadius: r, backgroundColor: color }, style]} />
);
const usePulse = () => {
  const opacity = useRef(new Animated.Value(0.55)).current;
  useEffect(() => {
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(opacity, { toValue: 1, duration: 800, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
      Animated.timing(opacity, { toValue: 0.55, duration: 800, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
    ]));
    loop.start(); return () => loop.stop();
  }, [opacity]);
  return opacity;
};

const SidebarSkeleton = ({ colors }: { colors: Colors }) => {
  const opacity = usePulse(); const bone = colors.skeleton;
  return (
    <View style={[styles.flex, { backgroundColor: colors.bg }]}>
      <Animated.View style={{ opacity }}>
        <View style={styles.skeletonContent}>
          <Bone w="100%" h={72} r={20} color={bone} />
          <Bone w="100%" h={100} r={20} color={bone} style={{ marginTop: 16 }} />
          <Bone w="100%" h={56} r={16} color={bone} style={{ marginTop: 16 }} />
          <Bone w="100%" h={72} r={16} color={bone} style={{ marginTop: 12 }} />
          <Bone w="100%" h={72} r={16} color={bone} style={{ marginTop: 12 }} />
        </View>
      </Animated.View>
    </View>
  );
};

// ============================================================
// COMPONENT
// ============================================================
interface MergedSidebarProps { activeTab?: string; setActiveTab?: (tab: string) => void; }

const MergedSidebar: React.FC<MergedSidebarProps> = ({ activeTab = 'browse', setActiveTab }) => {
  const { isDark } = useTheme();
  const navigation = useNavigation<NavigationProp<RootStackParamList>>();
  const insets = useSafeAreaInsets();
  const colors = getColors(isDark);

  const bottomActiveTab = 'browse';
  const handleSetActiveTab = setActiveTab ?? (() => {});

  const topInset = Math.max(insets.top || 0, Platform.OS === 'android' ? StatusBar.currentHeight ?? 0 : 0, 0);

  const [loading, setLoading] = useState(true);
  const [imageError, setImageError] = useState(false);
  const [selectedRole, setSelectedRole] = useState<TizzyOSRole | null>(null);
  const [roleSheetVisible, setRoleSheetVisible] = useState(false);
  const [profileData, setProfileData] = useState({ _id: '', name: 'User', email: '', phone: '', image: '' });
  const [userRoles, setUserRoles] = useState<TizzyOSRole[]>([]);

  useEffect(() => {
    let cancelled = false;
    const fetchUser = async () => {
      setLoading(true);
      try {
        const response = await me();
        if (cancelled) return;
        if (!response?.success || !response?.user) return;
        const user = response.user as any;
        const displayName = user.displayName || [user.firstName, user.lastName].filter(Boolean).join(' ').trim() || user.username || 'User';
        setProfileData({ _id: user.id ?? '', name: displayName, email: user.email ?? '', phone: user.phone ?? '', image: getImageUrl(user.profilePhoto) });
        const tizzyosApp = user.apps?.find((a: any) => (a.app || '').toUpperCase() === 'TIZZYOS');
        const roles = (tizzyosApp?.roles ?? []).map((r: string) => (r || '').toUpperCase()).filter((r: string): r is TizzyOSRole => (ALL_ROLES as string[]).includes(r));
        setUserRoles(roles); setSelectedRole(roles[0] ?? null);
      } catch (error) {
        if (cancelled) return;
        if (__DEV__) console.warn('[MergedSidebar.fetchUser]', error);
      } finally { if (!cancelled) setLoading(false); }
    };
    fetchUser(); return () => { cancelled = true; };
  }, []);

  const currentRole: TizzyOSRole | null = selectedRole && userRoles.includes(selectedRole) ? selectedRole : userRoles[0] ?? null;
  const currentMenu: MenuSection | null = currentRole ? ROLE_MENU_MAP[currentRole] : null;
  const applicableRoles = useMemo<TizzyOSRole[]>(() => ALL_ROLES.filter(r => !userRoles.includes(r) && !!APPLY_ROUTES[r]), [userRoles]);

  const bottomPad = 110 + Math.max(insets.bottom, 0);

  const handleItemPress = (segment: string) => {
    switch (segment) {
      case 'apply-seller': navigation.navigate('ApplySeller'); break;
      case 'add-product': navigation.navigate('ProductListing', { shouldRequestLocation: true }); break;
      case 'products': navigation.navigate('MyProducts'); break;
      case 'payout-portal': navigation.navigate('SellerEarnings'); break;
      case 'seller-orders': navigation.navigate('SellerOrders'); break;
      case 'apply-fws': navigation.navigate('ApplyFWS'); break;
      case 'fws-scanned-orders': navigation.navigate('FWSScannedOrders'); break;
      case 'handover-scanner': navigation.navigate('HandoverScanner'); break;
      case 'verifyqr-andmarkready-fordispatch': navigation.navigate('VerifyForDispatch'); break;
      case 'create-employee': navigation.navigate('CreateEmployee'); break;
      case 'employee-list': navigation.navigate('EmployeeList'); break;
      case 'apply-shipping': navigation.navigate('ApplyShipping'); break;
      case 'shipments': navigation.navigate('MyShipments'); break;
      case 'shipping-orders': navigation.navigate('ShippingOrders'); break;
      case 'driver-registration': navigation.navigate('DriverRegistration'); break;
      case 'my-rides': navigation.navigate('MyRides'); break;
      case 'earnings': navigation.navigate('DriverEarnings'); break;
      case 'driver-availability': navigation.navigate('DriverAvailability'); break;
      default: console.log('Navigate to:', segment);
    }
  };
  const selectRole = (role: TizzyOSRole) => {
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    setSelectedRole(role);
  };
  const handleApplyRole = (role: TizzyOSRole) => {
    const route = APPLY_ROUTES[role];
    setRoleSheetVisible(false);
    if (route) navigation.navigate(route);
  };

  // Header + content ab ScrollView ke andar hai — scroll pe header bhi scroll out hoga
  return (
    <View style={[styles.root, { backgroundColor: colors.bg }]}>
      <StatusBar barStyle="dark-content" />

      {loading ? (
        <SidebarSkeleton colors={colors} />
      ) : (
        <ScrollView
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{ paddingBottom: bottomPad }}
          scrollEventThrottle={16}
        >
          {/* ===== HEADER - AB SCROLL KE SAATH SCROLL OUT HOGA ===== */}
          <View
            style={[
              styles.headerBlock,
              {
                backgroundColor: colors.card,
                borderBottomColor: colors.border,
                paddingTop: topInset + 14,
              },
            ]}
          >
            <View style={styles.headerTop}>
              <View style={styles.brandWrap}>
                <View style={[styles.logoBox, { borderColor: colors.border }]}>
                  <Image
                    source={require('../../../../assets/images/tizzyos.png')}
                    style={styles.brandLogo}
                    resizeMode="cover"
                  />
                </View>
                <View>
                  <Text style={[styles.brandText, { color: colors.textPrimary }]}>TizzyOS</Text>
                  <Text style={[styles.brandSub, { color: colors.textMuted }]}>Browse • Manage • Grow</Text>
                </View>
              </View>
              <TouchableOpacity onPress={() => navigation.navigate('Profile')} activeOpacity={0.8}>
                <View style={styles.avatarWrap}>
                  {imageError || !profileData.image ? (
                    <DiceBearAvatar
                      seed={profileData.name || profileData.email || 'TizzyOS'}
                      size={44}
                      backgroundColor="#DBEAFE"
                      borderColor={colors.card}
                      borderWidth={2}
                    />
                  ) : (
                    <Image
                      source={{ uri: profileData.image }}
                      style={[styles.avatar, { borderColor: colors.card }]}
                      onError={() => setImageError(true)}
                    />
                  )}
                  <View style={[styles.onlineDot, { borderColor: colors.card }]} />
                </View>
              </TouchableOpacity>
            </View>
          </View>

          {/* ===== CONTENT ===== */}
          <View style={styles.sheetContent}>
            {/* GREETING CARD */}
            <View style={[styles.greetingCard, { backgroundColor: colors.card }]}>
              <View style={styles.greetingLeft}>
                <Text style={[styles.helloText, { color: colors.textPrimary }]}>
                  Hello, {profileData.name.split(' ')[0]}
                </Text>
                <Text style={[styles.helloSub, { color: colors.textMuted }]}>
                  {currentMenu ? currentMenu.title : 'Your Dashboard'}
                </Text>
              </View>
              <View style={[styles.greetingIcon, { backgroundColor: PRIMARY_LIGHT }]}>
                <Icon name="sparkles-outline" size={22} color={PRIMARY} />
              </View>
            </View>

            {/* PROFILE CARD */}
            <TouchableOpacity
              style={[styles.profileCard, { backgroundColor: colors.card }]}
              onPress={() => navigation.navigate('Profile')}
              activeOpacity={0.85}
            >
              <View style={styles.profileLeft}>
                {imageError || !profileData.image ? (
                  <DiceBearAvatar
                    seed={profileData.name || profileData.email || 'TizzyOS'}
                    size={52}
                    backgroundColor="#EFF6FF"
                    radius={16}
                  />
                ) : (
                  <Image source={{ uri: profileData.image }} style={styles.profileAvatarImg} />
                )}
                <View style={{ flex: 1 }}>
                  <Text style={[styles.profileName, { color: colors.textPrimary }]} numberOfLines={1}>
                    {profileData.name}
                  </Text>
                  <Text style={[styles.profileEmail, { color: colors.textMuted }]} numberOfLines={1}>
                    {profileData.email || profileData.phone || 'Tap to view profile'}
                  </Text>
                  <View style={styles.badgeRow}>
                    <View style={[styles.roleBadge, { backgroundColor: PRIMARY_LIGHT }]}>
                      <Text style={styles.roleBadgeText}>
                        {currentRole ? ROLE_LABELS[currentRole] : 'No Role'}
                      </Text>
                    </View>
                    <View style={styles.verifiedBadge}>
                      <Icon name="checkmark-circle" size={14} color="#10B981" />
                      <Text style={styles.verifiedText}>Verified</Text>
                    </View>
                  </View>
                </View>
              </View>
              <Icon name="chevron-forward" size={20} color={colors.textMuted} />
            </TouchableOpacity>

            {/* ROLE SELECTOR */}
            {userRoles.length > 0 && (
              <>
                <View style={styles.sectionHeaderRow}>
                  <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>Your Roles</Text>
                  <Text style={[styles.sectionCount, { color: colors.textMuted }]}>
                    {userRoles.length} active
                  </Text>
                </View>
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.rolesContent}
                >
                  {userRoles.map(role => {
                    const selected = role === currentRole;
                    return (
                      <TouchableOpacity
                        key={role}
                        style={[
                          styles.roleCard,
                          {
                            backgroundColor: selected ? PRIMARY : colors.card,
                            borderColor: selected ? PRIMARY : colors.border,
                          },
                        ]}
                        onPress={() => selectRole(role)}
                        activeOpacity={0.85}
                      >
                        <View
                          style={[
                            styles.roleIconBox,
                            { backgroundColor: selected ? '#FFFFFF2E' : PRIMARY_LIGHT },
                          ]}
                        >
                          <Icon
                            name={ROLE_ICONS[role] as any}
                            size={20}
                            color={selected ? '#fff' : PRIMARY}
                          />
                        </View>
                        <Text
                          style={[
                            styles.roleCardText,
                            { color: selected ? '#fff' : colors.textPrimary },
                          ]}
                        >
                          {ROLE_LABELS[role]}
                        </Text>
                        {selected && (
                          <View style={styles.roleCheck}>
                            <Icon name="checkmark" size={12} color={PRIMARY} />
                          </View>
                        )}
                      </TouchableOpacity>
                    );
                  })}
                </ScrollView>
              </>
            )}

            {/* ADD ROLE */}
            {applicableRoles.length > 0 ? (
              <TouchableOpacity
                style={styles.addRoleCard}
                onPress={() => setRoleSheetVisible(true)}
                activeOpacity={0.85}
              >
                <View style={styles.addRoleLeft}>
                  <View style={styles.addRoleIcon}>
                    <Icon name="add" size={22} color="#fff" />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.addRoleTitle}>Add a new role</Text>
                    <Text style={styles.addRoleSub}>
                      Unlock more dashboards • {applicableRoles.length} available
                    </Text>
                  </View>
                </View>
                <Icon name="arrow-forward-circle" size={28} color="#fff" />
              </TouchableOpacity>
            ) : currentMenu?.apply ? (
              <TouchableOpacity
                style={styles.addRoleCard}
                onPress={() => handleItemPress(currentMenu.apply!.segment)}
                activeOpacity={0.85}
              >
                <View style={styles.addRoleLeft}>
                  <View style={styles.addRoleIcon}>
                    <Icon name="add" size={22} color="#fff" />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.addRoleTitle}>{currentMenu.apply.title}</Text>
                    <Text style={styles.addRoleSub}>{currentMenu.apply.subtitle}</Text>
                  </View>
                </View>
                <Icon name="arrow-forward-circle" size={28} color="#fff" />
              </TouchableOpacity>
            ) : null}

            {/* MENU GROUPS */}
            {currentMenu ? (
              currentMenu.groups.map(group => (
                <View key={group.title} style={styles.groupWrap}>
                  <View style={styles.groupHeader}>
                    <Text style={[styles.groupLabel, { color: colors.textPrimary }]}>
                      {group.title}
                    </Text>
                    <View style={[styles.groupLine, { backgroundColor: colors.border }]} />
                  </View>
                  {group.items.map(item => (
                    <TouchableOpacity
                      key={item.segment}
                      style={[styles.menuCard, { backgroundColor: colors.card }]}
                      onPress={() => handleItemPress(item.segment)}
                      activeOpacity={0.85}
                    >
                      <View style={[styles.menuIcon, { backgroundColor: item.iconColor + '18' }]}>
                        <Icon name={item.iconName as any} size={24} color={item.iconColor} />
                      </View>
                      <View style={styles.menuTextWrap}>
                        <Text
                          style={[styles.menuTitle, { color: colors.textPrimary }]}
                          numberOfLines={1}
                        >
                          {item.title}
                        </Text>
                        <Text
                          style={[styles.menuSub, { color: colors.textMuted }]}
                          numberOfLines={1}
                        >
                          {item.subtitle}
                        </Text>
                      </View>
                      <View style={[styles.menuArrow, { backgroundColor: colors.bg }]}>
                        <Icon name="chevron-forward" size={16} color={colors.textMuted} />
                      </View>
                    </TouchableOpacity>
                  ))}
                </View>
              ))
            ) : (
              <View style={[styles.emptyCard, { backgroundColor: colors.card }]}>
                <View style={styles.emptyIcon}>
                  <Icon name="folder-open-outline" size={32} color={PRIMARY} />
                </View>
                <Text style={[styles.emptyTitle, { color: colors.textPrimary }]}>
                  No active roles yet
                </Text>
                <Text style={[styles.emptyText, { color: colors.textMuted }]}>
                  Apply for a role to unlock your dashboard.
                </Text>
                <TouchableOpacity
                  style={styles.emptyBtn}
                  onPress={() => setRoleSheetVisible(true)}
                >
                  <Text style={styles.emptyBtnText}>Browse Roles</Text>
                </TouchableOpacity>
              </View>
            )}

            {/* FOOTER HINT */}
            <Text style={[styles.footerHint, { color: colors.textMuted }]}>
              TizzyOS • Made for Sellers, Drivers & Partners
            </Text>
          </View>
        </ScrollView>
      )}

      <BottomNavigation activeTab={bottomActiveTab} setActiveTab={handleSetActiveTab} />

      {/* ADD ROLE SHEET */}
      <Modal
        visible={roleSheetVisible}
        transparent
        animationType="slide"
        onRequestClose={() => setRoleSheetVisible(false)}
      >
        <View style={styles.modalRoot}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setRoleSheetVisible(false)} />
          <View
            style={[
              styles.roleSheet,
              { backgroundColor: colors.card, paddingBottom: Math.max(insets.bottom, 16) + 8 },
            ]}
          >
            <View style={[styles.sheetHandle, { backgroundColor: colors.border }]} />
            <Text style={[styles.roleSheetTitle, { color: colors.textPrimary }]}>Add a role</Text>
            <Text style={[styles.roleSheetSub, { color: colors.textSecondary }]}>
              Apply for a new role to unlock its dashboard.
            </Text>
            {applicableRoles.map(role => {
              const menu = ROLE_MENU_MAP[role];
              return (
                <TouchableOpacity
                  key={role}
                  style={[styles.sheetItem, { backgroundColor: colors.bg }]}
                  onPress={() => handleApplyRole(role)}
                  activeOpacity={0.8}
                >
                  <View style={[styles.menuIcon, { backgroundColor: menu.iconColor + '18' }]}>
                    <Icon name={menu.iconName as any} size={22} color={menu.iconColor} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.menuTitle, { color: colors.textPrimary }]}>
                      {ROLE_LABELS[role]}
                    </Text>
                    <Text style={[styles.menuSub, { color: colors.textMuted }]}>{menu.title}</Text>
                  </View>
                  <Icon name="chevron-forward" size={18} color={colors.textMuted} />
                </TouchableOpacity>
              );
            })}
            <TouchableOpacity
              style={styles.sheetClose}
              onPress={() => setRoleSheetVisible(false)}
            >
              <Text style={styles.sheetCloseText}>Close</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </View>
  );
};

// ============================================================
// STYLES
// ============================================================
const styles = StyleSheet.create({
  root: { flex: 1 },
  flex: { flex: 1 },

  // Header block - now inside ScrollView
  headerBlock: {
    paddingHorizontal: H_PAD,
    paddingBottom: 16,
    borderBottomWidth: 1,
  },
  headerTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  brandWrap: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  logoBox: {
    width: 44, height: 44, borderRadius: 12, backgroundColor: '#fff', padding: 3,
    borderWidth: 1, overflow: 'hidden',
  },
  brandLogo: { width: '100%', height: '100%', borderRadius: 9 },
  brandText: { fontSize: 20, fontWeight: '800', letterSpacing: -0.4 },
  brandSub: { fontSize: 10, fontWeight: '600', letterSpacing: 0.6, textTransform: 'uppercase', marginTop: 2 },
  avatarWrap: { position: 'relative' },
  avatar: { width: 44, height: 44, borderRadius: 22, borderWidth: 2 },
  onlineDot: {
    position: 'absolute', right: 0, bottom: 0, width: 12, height: 12,
    borderRadius: 6, backgroundColor: '#22C55E', borderWidth: 2,
  },

  // Content
  sheetContent: { paddingHorizontal: H_PAD, paddingTop: 16 },
  skeletonContent: { paddingHorizontal: H_PAD, paddingTop: 20 },

  // Greeting Card
  greetingCard: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    paddingHorizontal: 16, paddingVertical: 14, borderRadius: 16, marginBottom: 16,
    shadowColor: '#0F172A', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.04, shadowRadius: 8, elevation: 1,
  },
  greetingLeft: { flex: 1 },
  helloText: { fontSize: 20, fontWeight: '800', letterSpacing: -0.4 },
  helloSub: { fontSize: 12, fontWeight: '500', marginTop: 3 },
  greetingIcon: { width: 42, height: 42, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },

  // Profile Card
  profileCard: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    padding: 14, borderRadius: 20,
    shadowColor: '#0F172A', shadowOffset: { width: 0, height: 6 }, shadowOpacity: 0.06, shadowRadius: 14, elevation: 3,
    marginBottom: 20,
  },
  profileLeft: { flexDirection: 'row', alignItems: 'center', gap: 12, flex: 1 },
  profileAvatarImg: { width: 52, height: 52, borderRadius: 16 },
  profileName: { fontSize: 16, fontWeight: '700', letterSpacing: -0.2 },
  profileEmail: { fontSize: 12, marginTop: 2 },
  badgeRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 7 },
  roleBadge: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 20 },
  roleBadgeText: { fontSize: 11, fontWeight: '700', color: PRIMARY },
  verifiedBadge: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  verifiedText: { fontSize: 11, fontWeight: '600', color: '#10B981' },

  // Sections
  sectionHeaderRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 },
  sectionTitle: { fontSize: 15, fontWeight: '700' },
  sectionCount: { fontSize: 12, fontWeight: '600' },
  rolesContent: { gap: 10, paddingBottom: 16 },
  roleCard: { width: 104, padding: 12, borderRadius: 18, borderWidth: 1, alignItems: 'flex-start', gap: 10, position: 'relative' },
  roleIconBox: { width: 38, height: 38, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  roleCardText: { fontSize: 13, fontWeight: '700' },
  roleCheck: {
    position: 'absolute', top: 8, right: 8, width: 18, height: 18,
    borderRadius: 9, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center',
  },

  // Add Role
  addRoleCard: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    backgroundColor: PRIMARY, padding: 16, borderRadius: 20, marginBottom: 20,
    shadowColor: PRIMARY, shadowOffset: { width: 0, height: 8 }, shadowOpacity: 0.28, shadowRadius: 14, elevation: 5,
  },
  addRoleLeft: { flexDirection: 'row', alignItems: 'center', gap: 12, flex: 1 },
  addRoleIcon: {
    width: 44, height: 44, borderRadius: 14, backgroundColor: '#FFFFFF2E',
    alignItems: 'center', justifyContent: 'center',
  },
  addRoleTitle: { fontSize: 15, fontWeight: '700', color: '#fff' },
  addRoleSub: { fontSize: 12, color: '#DBEAFE', marginTop: 2 },

  // Groups
  groupWrap: { marginBottom: 18 },
  groupHeader: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 12 },
  groupLabel: { fontSize: 13, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.7 },
  groupLine: { flex: 1, height: 1 },
  menuCard: {
    flexDirection: 'row', alignItems: 'center', gap: 13, padding: 14, borderRadius: 18, marginBottom: 10,
    shadowColor: '#0F172A', shadowOffset: { width: 0, height: 3 }, shadowOpacity: 0.04, shadowRadius: 10, elevation: 2,
  },
  menuIcon: { width: 50, height: 50, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  menuTextWrap: { flex: 1 },
  menuTitle: { fontSize: 15, fontWeight: '700', letterSpacing: -0.2, lineHeight: 20 },
  menuSub: { fontSize: 12, marginTop: 2, lineHeight: 16 },
  menuArrow: { width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },

  // Empty
  emptyCard: { padding: 24, borderRadius: 20, alignItems: 'center' },
  emptyIcon: {
    width: 64, height: 64, borderRadius: 20, backgroundColor: PRIMARY_LIGHT,
    alignItems: 'center', justifyContent: 'center', marginBottom: 14,
  },
  emptyTitle: { fontSize: 16, fontWeight: '700' },
  emptyText: { fontSize: 13, textAlign: 'center', lineHeight: 19, marginTop: 6 },
  emptyBtn: { backgroundColor: PRIMARY, paddingHorizontal: 22, paddingVertical: 11, borderRadius: 24, marginTop: 16 },
  emptyBtnText: { color: '#fff', fontWeight: '700', fontSize: 13 },
  footerHint: { fontSize: 11, textAlign: 'center', marginTop: 6, marginBottom: 8 },

  // Modal
  modalRoot: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.45)' },
  roleSheet: { borderTopLeftRadius: 28, borderTopRightRadius: 28, paddingHorizontal: H_PAD, paddingTop: 12 },
  sheetHandle: { width: 40, height: 4, borderRadius: 2, alignSelf: 'center', marginBottom: 18 },
  roleSheetTitle: { fontSize: 21, fontWeight: '800', letterSpacing: -0.4 },
  roleSheetSub: { fontSize: 13, marginTop: 5, marginBottom: 18 },
  sheetItem: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: 16, marginBottom: 10 },
  sheetClose: { backgroundColor: PRIMARY, paddingVertical: 13, borderRadius: 14, alignItems: 'center', marginTop: 6 },
  sheetCloseText: { color: '#fff', fontWeight: '700', fontSize: 14 },
});

export default MergedSidebar;