import { createContext, ReactNode, useCallback, useContext, useEffect, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut as fbSignOut, User } from 'firebase/auth';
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
  signInWithGoogle: () => Promise<void>;
  signOut: () => Promise<void>;
  saveProfile: (input: ProfileUpdateInput) => Promise<void>;
  clearAuthError: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [privateInfo, setPrivateInfo] = useState<UserPrivate | null>(null);
  const [profileLoading, setProfileLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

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
      handleFirestoreError(error, OperationType.GET, `${profilePath} | ${privatePath}`);
    } finally {
      setProfileLoading(false);
    }
  }, []);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      if (nextUser) {
        void loadOrCreateUserRecords(nextUser);
      } else {
        setProfile(null);
        setPrivateInfo(null);
        setProfileLoading(false);
      }
    });
    return unsubscribe;
  }, [loadOrCreateUserRecords]);

  const signInWithGoogle = useCallback(async () => {
    setAuthError(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Unable to sign in with Google.';
      if (!msg.includes('popup-closed-by-user')) {
        setAuthError(msg);
      }
    }
  }, []);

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

  const clearAuthError = useCallback(() => setAuthError(null), []);

  return (
    <AuthContext.Provider
      value={{
        user,
        authReady,
        profile,
        privateInfo,
        profileLoading,
        authError,
        signInWithGoogle,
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
