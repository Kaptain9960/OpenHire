import { createContext, ReactNode, useCallback, useContext, useEffect, useState } from 'react';
import {
  createUserWithEmailAndPassword,
  getRedirectResult,
  onAuthStateChanged,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signInWithRedirect,
  signOut as fbSignOut,
  updateProfile,
  User,
} from 'firebase/auth';
import { doc, getDoc, serverTimestamp, setDoc, updateDoc } from 'firebase/firestore';
import { auth, db, googleProvider } from '../firebase';
import { handleFirestoreError, OperationType } from '../lib/firestoreError';
import { FIELD_LIMITS, isValidOptionalHttpUrl, sanitizeText } from '../lib/validation';
import { registerUserForAlerts } from '../services/alertClient';
import { UserPrivate, UserProfile, WorkspaceMode } from '../types';

interface ProfileUpdateInput {
  displayName: string;
  headline: string;
  workspaceMode: WorkspaceMode;
  companyName: string;
  location: string;
  bio: string;
  portfolioUrl: string;
  skills: string[];
}

interface AuthContextValue {
  user: User | null;
  authReady: boolean;
  profile: UserProfile | null;
  privateInfo: UserPrivate | null;
  profileLoading: boolean;
  authError: string | null;
  authModalOpen: boolean;
  popupBlockedInIframe: boolean;
  openAuthModal: () => void;
  closeAuthModal: () => void;
  signInWithGoogle: () => Promise<void>;
  signInWithGoogleRedirect: () => Promise<void>;
  signInWithEmail: (email: string, password: string) => Promise<void>;
  signUpWithEmail: (displayName: string, email: string, password: string) => Promise<string>;
  sendPasswordReset: (email: string) => Promise<void>;
  resendVerificationEmail: () => Promise<void>;
  refreshAuthUser: () => Promise<boolean>;
  signOut: () => Promise<void>;
  saveProfile: (input: ProfileUpdateInput) => Promise<void>;
  clearAuthError: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function isInIframe(): boolean {
  try {
    return window.self !== window.top;
  } catch {
    return true;
  }
}

function getFirebaseErrorCode(error: unknown): string {
  if (error && typeof error === 'object' && 'code' in error) {
    const code = (error as { code?: unknown }).code;
    if (typeof code === 'string') return code;
  }
  return '';
}

function formatAuthErrorMessage(error: unknown): string {
  const code = getFirebaseErrorCode(error);
  const host = typeof window !== 'undefined' ? window.location.hostname : 'this domain';

  switch (code) {
    case 'auth/unauthorized-domain':
      return `Sign-in is not yet authorized for "${host}". Add "${host}" in Firebase Console → Authentication → Settings → Authorized domains.`;
    case 'auth/popup-blocked':
      return 'Browser blocked the Google sign-in pop-up. Allow pop-ups for this site or open OpenHire in a new browser tab.';
    case 'auth/cancelled-popup-request':
      return 'Sign-in was interrupted by another sign-in request. Please try again.';
    case 'auth/operation-not-allowed':
      return 'This sign-in provider is not enabled in Firebase Console → Authentication → Sign-in method.';
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Incorrect email or password. Please check your credentials and try again.';
    case 'auth/invalid-email':
      return 'Please enter a valid email address.';
    case 'auth/email-already-in-use':
      return 'An account already exists with this email. Switch to Sign In or reset your password.';
    case 'auth/weak-password':
      return 'Password must be at least 6 characters long.';
    case 'auth/too-many-requests':
      return 'Too many attempts. Please wait a moment and try again.';
    case 'auth/network-request-failed':
      return 'Network error during authentication. Check your internet connection and retry.';
    default:
      return error instanceof Error ? error.message : 'Unable to complete authentication.';
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [privateInfo, setPrivateInfo] = useState<UserPrivate | null>(null);
  const [profileLoading, setProfileLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [popupBlockedInIframe, setPopupBlockedInIframe] = useState(false);

  const loadOrCreateUserRecords = useCallback(async (firebaseUser: User) => {
    setProfileLoading(true);
    const profilePath = `userProfiles/${firebaseUser.uid}`;
    const privatePath = `userPrivate/${firebaseUser.uid}`;

    try {
      const [profileSnap, privateSnap] = await Promise.all([
        getDoc(doc(db, 'userProfiles', firebaseUser.uid)),
        getDoc(doc(db, 'userPrivate', firebaseUser.uid)),
      ]);

      if (profileSnap.exists()) {
        setProfile(profileSnap.data() as UserProfile);
      } else if (firebaseUser.emailVerified) {
        const defaultName = sanitizeText(
          firebaseUser.displayName || firebaseUser.email?.split('@')[0] || 'OpenHire Member',
          FIELD_LIMITS.displayNameMax
        );
        const initialProfile: Omit<UserProfile, 'createdAt' | 'updatedAt'> & {
          createdAt: ReturnType<typeof serverTimestamp>;
          updatedAt: ReturnType<typeof serverTimestamp>;
        } = {
          uid: firebaseUser.uid,
          displayName: defaultName.length >= 2 ? defaultName : 'OpenHire Member',
          headline: 'Open to opportunities & team collaboration',
          workspaceMode: 'candidate',
          companyName: '',
          location: '',
          bio: '',
          portfolioUrl: '',
          skills: [],
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };
        await setDoc(doc(db, 'userProfiles', firebaseUser.uid), initialProfile);
        const createdSnap = await getDoc(doc(db, 'userProfiles', firebaseUser.uid));
        setProfile(createdSnap.exists() ? (createdSnap.data() as UserProfile) : null);
      }

      if (privateSnap.exists()) {
        setPrivateInfo(privateSnap.data() as UserPrivate);
      } else if (firebaseUser.emailVerified && firebaseUser.email) {
        const emailVal = sanitizeText(firebaseUser.email, 160);
        await setDoc(doc(db, 'userPrivate', firebaseUser.uid), {
          uid: firebaseUser.uid,
          email: emailVal,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        const createdPrivateSnap = await getDoc(doc(db, 'userPrivate', firebaseUser.uid));
        setPrivateInfo(createdPrivateSnap.exists() ? (createdPrivateSnap.data() as UserPrivate) : null);
      }

      if (firebaseUser.emailVerified && firebaseUser.email) {
        void registerUserForAlerts(
          firebaseUser,
          profileSnap.exists()
            ? (profileSnap.data() as UserProfile).displayName
            : firebaseUser.displayName || undefined
        );
      }
    } catch (error) {
      // Log structured Firestore diagnostic without crashing onAuthStateChanged with an unhandled rejection
      try {
        handleFirestoreError(error, OperationType.GET, `${profilePath} | ${privatePath}`);
      } catch (structuredErr) {
        console.warn('User profile sync deferred:', structuredErr);
      }
    } finally {
      setProfileLoading(false);
    }
  }, []);

  useEffect(() => {
    void getRedirectResult(auth).catch((error) => {
      const code = getFirebaseErrorCode(error);
      if (code && code !== 'auth/no-auth-event') {
        setAuthError(formatAuthErrorMessage(error));
      }
    });

    const unsubscribe = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      if (nextUser) {
        setAuthModalOpen(false);
        setPopupBlockedInIframe(false);
        void loadOrCreateUserRecords(nextUser);
      } else {
        setProfile(null);
        setPrivateInfo(null);
        setProfileLoading(false);
      }
    });
    return unsubscribe;
  }, [loadOrCreateUserRecords]);

  const openAuthModal = useCallback(() => {
    setAuthError(null);
    setPopupBlockedInIframe(false);
    setAuthModalOpen(true);
  }, []);

  const closeAuthModal = useCallback(() => {
    setAuthModalOpen(false);
  }, []);

  const signInWithGoogleRedirect = useCallback(async () => {
    setAuthError(null);
    try {
      await signInWithRedirect(auth, googleProvider);
    } catch (error) {
      setAuthError(formatAuthErrorMessage(error));
    }
  }, []);

  const signInWithGoogle = useCallback(async () => {
    setAuthError(null);
    setPopupBlockedInIframe(false);
    try {
      await signInWithPopup(auth, googleProvider);
      setAuthModalOpen(false);
    } catch (error) {
      const code = getFirebaseErrorCode(error);
      if (code === 'auth/popup-closed-by-user') {
        return;
      }

      const shouldFallbackToRedirect =
        code === 'auth/popup-blocked' ||
        code === 'auth/operation-not-supported-in-this-environment' ||
        code === 'auth/web-storage-unsupported';

      if (shouldFallbackToRedirect && !isInIframe()) {
        try {
          await signInWithRedirect(auth, googleProvider);
          return;
        } catch (redirectErr) {
          setAuthError(formatAuthErrorMessage(redirectErr));
          return;
        }
      }

      if (shouldFallbackToRedirect && isInIframe()) {
        setPopupBlockedInIframe(true);
      }

      setAuthError(formatAuthErrorMessage(error));
    }
  }, []);

  const signInWithEmail = useCallback(async (email: string, password: string) => {
    setAuthError(null);
    try {
      await signInWithEmailAndPassword(auth, email.trim(), password);
      setAuthModalOpen(false);
    } catch (error) {
      const msg = formatAuthErrorMessage(error);
      setAuthError(msg);
      throw new Error(msg);
    }
  }, []);

  const signUpWithEmail = useCallback(
    async (displayName: string, email: string, password: string): Promise<string> => {
      setAuthError(null);
      try {
        const cleanName = sanitizeText(displayName, FIELD_LIMITS.displayNameMax);
        const cred = await createUserWithEmailAndPassword(auth, email.trim(), password);
        if (cleanName.length >= 2) {
          await updateProfile(cred.user, { displayName: cleanName });
        }
        await sendEmailVerification(cred.user);
        setAuthModalOpen(false);
        return `Account created! A verification link was sent to ${email.trim()}. Click that link, then click "I've Verified — Refresh" to activate email alerts and applications.`;
      } catch (error) {
        const msg = formatAuthErrorMessage(error);
        setAuthError(msg);
        throw new Error(msg);
      }
    },
    []
  );

  const sendPasswordReset = useCallback(async (email: string) => {
    setAuthError(null);
    try {
      await sendPasswordResetEmail(auth, email.trim());
    } catch (error) {
      const msg = formatAuthErrorMessage(error);
      setAuthError(msg);
      throw new Error(msg);
    }
  }, []);

  const resendVerificationEmail = useCallback(async () => {
    if (!auth.currentUser) throw new Error('Sign in first to resend verification email.');
    await sendEmailVerification(auth.currentUser);
  }, []);

  const refreshAuthUser = useCallback(async (): Promise<boolean> => {
    if (!auth.currentUser) return false;
    await auth.currentUser.reload();
    const refreshed = auth.currentUser;
    setUser(refreshed);
    if (refreshed.emailVerified) {
      await loadOrCreateUserRecords(refreshed);
      return true;
    }
    return false;
  }, [loadOrCreateUserRecords]);

  const signOut = useCallback(async () => {
    setAuthError(null);
    await fbSignOut(auth);
    setProfile(null);
    setPrivateInfo(null);
  }, []);

  const saveProfile = useCallback(
    async (input: ProfileUpdateInput) => {
      if (!user) throw new Error('You must be signed in to update your profile.');
      const displayName = sanitizeText(input.displayName, FIELD_LIMITS.displayNameMax);
      if (displayName.length < FIELD_LIMITS.displayNameMin) {
        throw new Error(`Display name must be at least ${FIELD_LIMITS.displayNameMin} characters.`);
      }
      const portfolioUrl = sanitizeText(input.portfolioUrl, FIELD_LIMITS.portfolioUrlMax);
      if (!isValidOptionalHttpUrl(portfolioUrl)) {
        throw new Error('Portfolio URL must begin with http:// or https://.');
      }

      const cleanedSkills = input.skills
        .map((s) => sanitizeText(s, FIELD_LIMITS.skillMaxLen))
        .filter((s) => s.length > 0)
        .slice(0, FIELD_LIMITS.skillsMaxCount);

      const payload = {
        displayName,
        headline: sanitizeText(input.headline, FIELD_LIMITS.headlineMax),
        workspaceMode: input.workspaceMode,
        companyName: sanitizeText(input.companyName, FIELD_LIMITS.companyNameMax),
        location: sanitizeText(input.location, FIELD_LIMITS.locationMax),
        bio: sanitizeText(input.bio, FIELD_LIMITS.bioMax),
        portfolioUrl,
        skills: cleanedSkills,
        updatedAt: serverTimestamp(),
      };

      const path = `userProfiles/${user.uid}`;
      try {
        await updateDoc(doc(db, 'userProfiles', user.uid), payload);
        const updatedSnap = await getDoc(doc(db, 'userProfiles', user.uid));
        if (updatedSnap.exists()) {
          setProfile(updatedSnap.data() as UserProfile);
        }
      } catch (error) {
        handleFirestoreError(error, OperationType.UPDATE, path);
      }
    },
    [user]
  );

  const clearAuthError = useCallback(() => {
    setAuthError(null);
    setPopupBlockedInIframe(false);
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        authReady,
        profile,
        privateInfo,
        profileLoading,
        authError,
        authModalOpen,
        popupBlockedInIframe,
        openAuthModal,
        closeAuthModal,
        signInWithGoogle,
        signInWithGoogleRedirect,
        signInWithEmail,
        signUpWithEmail,
        sendPasswordReset,
        resendVerificationEmail,
        refreshAuthUser,
        signOut,
        saveProfile,
        clearAuthError,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
