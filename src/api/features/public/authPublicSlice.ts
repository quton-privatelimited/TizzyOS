import { TIZZYOS_API_BASE_URL } from '../../connections/snippet/apiBaseUrl';
import { API_ENDPOINTS } from '../../connections/snippet/apiEndpoints';
import {
  apiRequest,
  clearLocalAuth,
} from '../../../core/utils/handler/apiClient';
import {
  getSessionToken,
  setAuthTokens,
  setToken,
} from '../../connections/token/tokenSlice';

// ============================================================
// PAYLOAD TYPES
// ============================================================

/**
 * SEND OTP - Step 1 (TIZZYOS)
 * Same flow for new and existing users.
 * Do not send app or tizzyosRoles.
 * Backend fixes app = TIZZYOS and default role = SELLER.
 * If the number already exists in TIZZYGO, the same account
 * gets TIZZYOS SELLER added, TIZZYGO USER stays untouched.
 */
export interface ConnectSendOtpPayload {
  phone: string; // with country code, e.g. +919876543210
  deviceName?: string;
}

/**
 * VERIFY OTP - Step 2 (TIZZYOS)
 * Existing user logs in, new user is created automatically.
 */
export interface ConnectVerifyOtpPayload {
  verificationId: string;
  code: string;
}

export interface ConnectResendOtpPayload {
  verificationId: string;
}

export interface ConnectRequestAddPhonePayload {
  phone: string;
}

export interface ConnectVerifyAddPhonePayload {
  verificationId: string;
  code: string;
}

export interface ConnectUpdateProfilePayload {
  firstName?: string;
  lastName?: string;
  displayName?: string;
  username?: string;
  connectAddress?: string;
  dateOfBirth?: string;
  gender?: string | null;
  bio?: string;
  recoveryConnect?: string;
  preferences?: {
    theme?: 'system' | 'light' | 'dark';
    color?: string | null;
    language?: string;
  };
}

export interface ConnectProfilePhotoUploadUrlPayload {
  fileName: string;
  fileType: string;
  fileSize?: number;
}

export interface ConnectProfilePhotoConfirmPayload {
  filePath: string;
}

export interface ConnectUpdateAppRolePayload {
  userId?: string; // only when admin updates another user
  app: 'TIZZYOS';
  roles: string[]; // ["SELLER", "FWS", "SHIPPING", "CAB", "RENT"]
}

// ============================================================
// RESPONSE TYPES
// ============================================================

export interface ConnectApp {
  app: string;
  roles: string[];
}

export interface ConnectUser {
  id: string;
  firstName?: string;
  lastName?: string;
  username?: string;
  connectAddress?: string;
  displayName?: string;
  profilePhoto?: string | null;
  phone?: string;
  phoneVerified?: boolean;
  connectVerified?: boolean;
  role?: string;
  status?: string;
  apps?: ConnectApp[];
  dateOfBirth?: string;
  gender?: string | null;
  bio?: string;
  recoveryConnect?: string;
  preferences?: {
    theme?: 'system' | 'light' | 'dark';
    color?: string | null;
    language?: string;
  };
  createdAt?: string;
  updatedAt?: string;
}

export interface ConnectAuthResponse {
  success?: boolean;
  accessToken?: string;
  sessionToken?: string;
  verificationRequired?: boolean;
  verificationId?: string | null;
  expiresInSeconds?: number;
  phone?: string | null;
  message?: string;
  user?: ConnectUser;
  isNewUser?: boolean;
  /**
   * Development-only OTP bypass marker.
   * When true, the backend skipped Twilio and the frontend may
   * proceed to verify with any 6-digit code (e.g. "000000").
   */
  otpBypassed?: boolean;
  [key: string]: unknown;
}

export interface ConnectMeResponse {
  success: boolean;
  message?: string;
  user: ConnectUser;
}

export interface ConnectRefreshResponse {
  success?: boolean;
  message?: string;
  accessToken: string;
}

export interface ConnectLogoutResponse {
  success: boolean;
  message: string;
}

export interface ConnectProfilePhotoUploadUrlResponse {
  success: boolean;
  uploadUrl: string;
  filePath: string;
  publicUrl: string;
  message?: string;
}

export interface ConnectProfilePhotoConfirmResponse {
  success: boolean;
  message?: string;
  profilePhoto?: string;
  user?: ConnectUser;
}

export interface ConnectUpdateAppRoleResponse {
  success?: boolean;
  message?: string;
  userId?: string;
  apps?: ConnectApp[];
  activeApp?: string;
  activeRoles?: string[];
  [key: string]: unknown;
}

// ============================================================
// TOKEN HELPERS
// ============================================================

const saveTokensIfPresent = async (
  data: ConnectAuthResponse,
): Promise<ConnectAuthResponse> => {
  if (data.accessToken && data.sessionToken) {
    await setAuthTokens({
      accessToken: data.accessToken,
      sessionToken: data.sessionToken,
    });
  } else if (data.accessToken) {
    await setToken(data.accessToken);
  }

  return data;
};

// ============================================================
// AUTH API - UNIFIED PHONE OTP (TIZZYOS)
// ============================================================

export const sendOtp = async (
  payload: ConnectSendOtpPayload,
): Promise<ConnectAuthResponse> => {
  if (!payload?.phone?.trim()) {
    throw new Error('Phone number is required.');
  }

  return apiRequest<ConnectAuthResponse>(
    `${TIZZYOS_API_BASE_URL}${API_ENDPOINTS.SEND_OTP}`,
    {
      method: 'POST',
      body: JSON.stringify({
        phone: payload.phone.trim(),
        deviceName: payload.deviceName,
      }),
      auth: false,
      retryOnUnauthorized: false,
    },
  );
};

export const verifyOtp = async (
  payload: ConnectVerifyOtpPayload,
): Promise<ConnectAuthResponse> => {
  const data = await apiRequest<ConnectAuthResponse>(
    `${TIZZYOS_API_BASE_URL}${API_ENDPOINTS.VERIFY_OTP}`,
    {
      method: 'POST',
      body: JSON.stringify(payload),
      auth: false,
      retryOnUnauthorized: false,
    },
  );

  return saveTokensIfPresent(data);
};

export const resendOtp = async (
  payload: ConnectResendOtpPayload,
): Promise<ConnectAuthResponse> => {
  return apiRequest<ConnectAuthResponse>(
    `${TIZZYOS_API_BASE_URL}${API_ENDPOINTS.RESEND_OTP}`,
    {
      method: 'POST',
      body: JSON.stringify(payload),
      auth: false,
      retryOnUnauthorized: false,
    },
  );
};

// ============================================================
// PHONE MANAGEMENT
// ============================================================

export const requestAddPhone = async (
  payload: ConnectRequestAddPhonePayload,
): Promise<ConnectAuthResponse> => {
  return apiRequest<ConnectAuthResponse>(
    `${TIZZYOS_API_BASE_URL}${API_ENDPOINTS.PHONE_ADD}`,
    {
      method: 'POST',
      body: JSON.stringify(payload),
    },
  );
};

export const verifyAddPhone = async (
  payload: ConnectVerifyAddPhonePayload,
): Promise<ConnectAuthResponse> => {
  // Protected route: auth token must be sent.
  // Old code had auth: false here, that would fail with 401.
  return apiRequest<ConnectAuthResponse>(
    `${TIZZYOS_API_BASE_URL}${API_ENDPOINTS.PHONE_VERIFY}`,
    {
      method: 'POST',
      body: JSON.stringify(payload),
    },
  );
};

// ============================================================
// PROFILE
// ============================================================

export const updateProfile = async (
  payload: ConnectUpdateProfilePayload,
): Promise<ConnectAuthResponse> => {
  return apiRequest<ConnectAuthResponse>(
    `${TIZZYOS_API_BASE_URL}${API_ENDPOINTS.PROFILE}`,
    {
      method: 'PATCH',
      body: JSON.stringify(payload),
    },
  );
};

// ============================================================
// PROFILE PHOTO - FIREBASE UPLOAD FLOW
// ============================================================

export const requestProfilePhotoUploadUrl = async (
  payload: ConnectProfilePhotoUploadUrlPayload,
): Promise<ConnectProfilePhotoUploadUrlResponse> => {
  return apiRequest<ConnectProfilePhotoUploadUrlResponse>(
    `${TIZZYOS_API_BASE_URL}${API_ENDPOINTS.PROFILE_PHOTO_UPLOAD_URL}`,
    {
      method: 'POST',
      body: JSON.stringify(payload),
    },
  );
};

export const uploadFileToFirebase = async (
  uploadUrl: string,
  file: {
    uri: string;
    type: string;
    name: string;
  },
): Promise<void> => {
  const response = await fetch(file.uri);
  const blob = await response.blob();

  const uploadRes = await fetch(uploadUrl, {
    method: 'PUT',
    headers: {
      'Content-Type': file.type,
    },
    body: blob,
  });

  if (!uploadRes.ok) {
    throw new Error(`Firebase upload failed (${uploadRes.status})`);
  }
};

export const confirmProfilePhoto = async (
  payload: ConnectProfilePhotoConfirmPayload,
): Promise<ConnectProfilePhotoConfirmResponse> => {
  return apiRequest<ConnectProfilePhotoConfirmResponse>(
    `${TIZZYOS_API_BASE_URL}${API_ENDPOINTS.PROFILE_PHOTO_CONFIRM}`,
    {
      method: 'POST',
      body: JSON.stringify(payload),
    },
  );
};

export const uploadProfilePhoto = async (file: {
  uri: string;
  type: string;
  name: string;
  size?: number;
}): Promise<ConnectProfilePhotoConfirmResponse> => {
  const urlResponse = await requestProfilePhotoUploadUrl({
    fileName: file.name,
    fileType: file.type,
    fileSize: file.size,
  });

  if (!urlResponse.success || !urlResponse.uploadUrl) {
    throw new Error(urlResponse.message || 'Failed to get upload URL');
  }

  await uploadFileToFirebase(urlResponse.uploadUrl, file);

  return confirmProfilePhoto({ filePath: urlResponse.filePath });
};

export const deleteProfilePhoto = async (): Promise<ConnectAuthResponse> => {
  return apiRequest<ConnectAuthResponse>(
    `${TIZZYOS_API_BASE_URL}${API_ENDPOINTS.PROFILE_PHOTO_DELETE}`,
    {
      method: 'DELETE',
    },
  );
};

// ============================================================
// AUTH API - SESSION
// ============================================================

export const me = async (): Promise<ConnectMeResponse> => {
  return apiRequest<ConnectMeResponse>(
    `${TIZZYOS_API_BASE_URL}${API_ENDPOINTS.ME}`,
    {
      method: 'GET',
    },
  );
};

export const refresh = async (): Promise<ConnectRefreshResponse> => {
  const sessionToken = await getSessionToken();

  if (!sessionToken) {
    throw new Error('No session token is stored.');
  }

  const response = await fetch(
    `${TIZZYOS_API_BASE_URL}${API_ENDPOINTS.REFRESH}`,
    {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        'x-session-token': sessionToken,
      },
    },
  );

  const result = await response.json().catch(() => null);

  if (!response.ok) {
    throw new Error(result?.message || `Refresh failed (${response.status}).`);
  }

  const accessToken = result?.accessToken ?? result?.data?.accessToken;

  if (typeof accessToken !== 'string' || !accessToken) {
    throw new Error('Refresh response did not contain an access token.');
  }

  await setToken(accessToken);

  return {
    ...result,
    accessToken,
  } as ConnectRefreshResponse;
};

export const logout = async (): Promise<ConnectLogoutResponse> => {
  try {
    const sessionToken = await getSessionToken();

    return await apiRequest<ConnectLogoutResponse>(
      `${TIZZYOS_API_BASE_URL}${API_ENDPOINTS.LOGOUT}`,
      {
        method: 'POST',
        headers: sessionToken ? { 'x-session-token': sessionToken } : {},
      },
    );
  } finally {
    await clearLocalAuth();
  }
};

// ============================================================
// PROFILE API - UPDATE APP ROLES (TIZZYOS ONLY)
// ============================================================

export const updateAppRole = async (
  payload: ConnectUpdateAppRolePayload,
): Promise<ConnectUpdateAppRoleResponse> => {
  if (
    !payload ||
    payload.app !== 'TIZZYOS' ||
    !Array.isArray(payload.roles) ||
    payload.roles.length === 0
  ) {
    throw new Error('App must be TIZZYOS and at least one role is required.');
  }

  return apiRequest<ConnectUpdateAppRoleResponse>(
    `${TIZZYOS_API_BASE_URL}${API_ENDPOINTS.UPDATE_APP_ROLE}`,
    {
      method: 'POST',
      body: JSON.stringify(payload),
    },
  );
};