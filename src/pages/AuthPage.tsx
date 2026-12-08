
  const handleGoogleSignIn = async () => {
    setError(null);
    setGoogleBusy(true);

    try {
      const result = await signInWithGoogleFirebase();

      // Mobile redirect has started. Login completes after returning to this page.
      if (result.redirecting) return;

      const res = await apiRequest<{ token: string; user: PublicUser }>(
        '/api/auth/google',
        {
          method: 'POST',
          body: JSON.stringify({ idToken: result.idToken }),
        }
      );

      if (mode === 'admin-login' && !isStaffUser(res.user)) {
        throw new Error(
          `Google account (${res.user.email}) is not assigned an administrator role.`
        );
      }

      setAuthenticatedSession(res.token, res.user);
      notify(`Signed in with Google as ${res.user.name}.`, 'success');
      completeSignInRouting(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Google sign-in failed.');
    } finally {
      setGoogleBusy(false);
    }
  };

  useEffect(() => {
    let cancelled = false;

    const finishRedirectSignIn = async () => {
      try {
        const result = await getGoogleRedirectResult();

        if (cancelled) return;

        if (!result) {
          setError(
            'Google sign-in returned without an authentication result. Please try again.'
          );
          return;
        }

        setGoogleBusy(true);

        const res = await apiRequest<{ token: string; user: PublicUser }>(
          '/api/auth/google',
          {
            method: 'POST',
            body: JSON.stringify({ idToken: result.idToken }),
          }
        );

        if (cancelled) return;

        if (mode === 'admin-login' && !isStaffUser(res.user)) {
          throw new Error(
            `Google account (${res.user.email}) is not assigned an administrator role.`
          );
        }

        setAuthenticatedSession(res.token, res.user);
        notify(`Signed in with Google as ${res.user.name}.`, 'success');
        completeSignInRouting(res.user);
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Google redirect sign-in failed.');
        }
      } finally {
        if (!cancelled) setGoogleBusy(false);
      }
    };

    void finishRedirectSignIn();

    return () => {
      cancelled = true;
    };
  }, []);

  const pwStrength = passwordStrength(password);
 
