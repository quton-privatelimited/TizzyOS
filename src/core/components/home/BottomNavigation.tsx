// components/BottomNavigation.tsx
import React from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
} from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import Icon from 'react-native-vector-icons/Ionicons';
import { useTheme } from '../../contexts/theme/ThemeContext';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import ReactNativeHapticFeedback from 'react-native-haptic-feedback';

// Type definitions for props
interface BottomNavigationProps {
  activeTab: string;
  setActiveTab: (tab: string) => void;
}

// Tab item type
interface TabItem {
  id: string;
  label: string;
  icon: string;
  activeIcon: string;
  onPress: () => void;
}

// Define navigation param types
type RootStackParamList = {
  Home: undefined;
  ShopDetails: undefined;
  Chat: undefined;
  Profile: undefined;
  [key: string]: any;
};

// Haptic options
const hapticOptions = {
  enableVibrateFallback: true,
  ignoreAndroidSystemSettings: false,
};

const BottomNavigation = ({
  activeTab,
  setActiveTab,
}: BottomNavigationProps) => {
  const { isDark } = useTheme();
  const navigation =
    useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const insets = useSafeAreaInsets();

  // Haptic feedback functions
  const triggerLightHaptic = () => {
    ReactNativeHapticFeedback.trigger('impactLight', hapticOptions);
  };

  const triggerMediumHaptic = () => {
    ReactNativeHapticFeedback.trigger('impactMedium', hapticOptions);
  };

  // Dynamic colors based on theme
  const themeColors = {
    background: isDark ? '#1E293B' : '#FFFFFF',
    text: isDark ? '#94A3B8' : '#9CA3AF',
    activeText: isDark ? '#F8FAFC' : '#111827',
    border: isDark ? '#334155' : '#F1F5F9',
  };

  // Tabs: Home → Browse → Chat → Profile
  const tabs: TabItem[] = [
    {
      id: 'home',
      label: 'Home',
      icon: 'home-outline',
      activeIcon: 'home',
      onPress: () => {
        triggerLightHaptic();
        setActiveTab('home');
        navigation.navigate('Home');
      },
    },
    {
      id: 'browse',
      label: 'Browse',
      icon: 'compass-outline',
      activeIcon: 'compass',
      onPress: () => {
        triggerMediumHaptic();
        setActiveTab('browse');
        navigation.navigate('Browse');
      },
    },
    {
      id: 'chat',
      label: 'Chat',
      icon: 'chatbubble-outline',
      activeIcon: 'chatbubble',
      onPress: () => {
        triggerLightHaptic();
        setActiveTab('chat');
        navigation.navigate('Chat');
      },
    },
    {
      id: 'profile',
      label: 'Profile',
      icon: 'person-outline',
      activeIcon: 'person',
      onPress: () => {
        triggerMediumHaptic();
        setActiveTab('profile');
        navigation.navigate('Profile');
      },
    },
  ];

  return (
    <View
      style={[
        styles.wrapper,
        {
          bottom: Math.max(insets.bottom, 14),
          paddingHorizontal: 12,
        },
      ]}
    >
      <View
        style={[
          styles.capsule,
          {
            backgroundColor: themeColors.background,
            borderColor: themeColors.border,
            shadowColor: '#000',
          },
        ]}
      >
        {tabs.map(tab => {
          const isActive = activeTab === tab.id;

          return (
            <TouchableOpacity
              key={tab.id}
              style={styles.tab}
              onPress={tab.onPress}
              activeOpacity={0.7}
            >
              <View style={styles.iconWrapper}>
                <Icon
                  name={isActive ? tab.activeIcon : tab.icon}
                  size={22}
                  color={isActive ? themeColors.activeText : themeColors.text}
                />
              </View>

              <Text
                style={[
                  styles.label,
                  {
                    color: isActive
                      ? themeColors.activeText
                      : themeColors.text,
                    fontWeight: isActive ? '600' : '400',
                  },
                ]}
                numberOfLines={1}
              >
                {tab.label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  wrapper: {
    position: 'absolute',
    left: 0,
    right: 0,
    zIndex: 1000,
    alignItems: 'center',
  },
  capsule: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    width: '100%',
    maxWidth: 420,
    height: 68,
    borderRadius: 40,
    paddingHorizontal: 6,
    borderWidth: 1,
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.08,
    shadowRadius: 16,
    elevation: 12,
  },
  tab: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    height: '100%',
    gap: 3,
  },
  iconWrapper: {
    width: 26,
    height: 26,
    alignItems: 'center',
    justifyContent: 'center',
  },
  label: {
    fontSize: 10,
    letterSpacing: 0.1,
  },
});

export default BottomNavigation;