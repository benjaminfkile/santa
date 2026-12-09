// docs/site.md sections 7.1 and 19. The only site-coded strings; everything
// else a visitor reads comes from the content document.

// 1st, 2nd, 3rd, 4th ... 11th, 12th, 13th ... 21st.
export function ordinal(n: number): string {
  const tens = n % 100;
  if (tens >= 11 && tens <= 13) return `${n}th`;
  const ones = n % 10;
  return `${n}${ones === 1 ? "st" : ones === 2 ? "nd" : ones === 3 ? "rd" : "th"}`;
}

export const copy = {
  loading: {
    initial: "Loading",
    slow: "Still trying to reach the server",
  },
  reload: {
    title: "A fresh update is ready",
    body: "The site needs to reload to get the latest updates.",
    button: "Reload",
  },
  banners: {
    updatesPaused: "Updates paused, retrying",
    offline: "You appear to be offline",
    preview: "Preview",
    previewLive: (time: string) => `Live, last change ${time}`,
    previewReconnecting: "Reconnecting",
    previewExpired: "This preview link has expired",
    previewExit: "Exit preview",
    previewRetry: "Retry",
  },
  notFound: {
    heading: "This page flew off course",
    line: "Santa checked the list twice and this page is not on it.",
    home: "Back to home",
  },
  alertsVerify: {
    confirming: "Confirming your alerts",
    success: "Your alerts are on",
    successLine: "We will email you when Santa is scheduled and when he lifts off.",
    invalid: "This link is not valid",
    expired: "This link has expired or is not valid",
    network: "Could not reach the server",
    retry: "Retry",
    home: "Home",
  },
  alertsUnsubscribe: {
    processing: "Processing",
    success: "You are unsubscribed",
    successLine: "We will not email you again.",
    invalid: "This link is not valid",
    expired: "This link has expired or is not valid",
    network: "Could not reach the server",
    retry: "Retry",
    home: "Home",
  },
  signIn: {
    hint: "Sign in to continue",
    button: "Sign in",
    signOut: "Sign out",
  },
  errors: {
    generic: "Something went wrong. Please try again.",
    unreachable: "Could not reach the server.",
    misconfigured: (variable: string) =>
      `Site misconfigured: ${variable} is missing or malformed.`,
  },
  live: {
    live: "Live",
    updating: "Polling",

    offline: "Offline",
    updatedAgo: (seconds: number) => `Updated ${seconds}s ago`,
    watchingSuffix: " watching",
    waitingForFix: "Waiting for the first fix",
    signalLostAgo: (seconds: number) => `No update for ${seconds}s`,
    unavailablePlaceholder: "N/A",
  },
  map: {
    unavailable: "Map unavailable",
    retry: "Reload the page",
    trackerMenu: "Tracker menu",
    messages: {
      label: "Latest message",
      labelUnread: "Latest message, new",
      title: "Flight updates",
      newMarker: "New",
      close: "Close",
    },
    cookieTally: {
      hide: "Hide the cookie counts",
      show: "Show the cookie counts",
      // The hidden label read after the total beside the leave-a-cookie glyph.
      total: "cookies in all",
    },
    airborne: {
      // The pill shows only the elapsed time; this is its accessible prefix.
      label: "Airborne for",
    },
    distance: {
      // The pill shows only the value; this is its accessible prefix.
      label: "Distance to Santa",
      // After the value, past a middle dot, while the visitor is outside
      // the event box.
      outside: "outside the area",
    },
    flightDock: {
      title: "Flight data",
      speed: "Speed",
      altitude: "Altitude",
      heading: "Heading",
      airborne: "Airborne",
      distance: "Distance",
      accuracy: "Accuracy",
    },
    zoomIn: "Zoom in",
    zoomOut: "Zoom out",
    centerOnSanta: "Center on Santa",
    northUp: "Point north up",
    snow: "Snow",
    routeStart: "Starts here",
    routeMap: {
      region: "Santa's planned route; the star marks where he starts",
      fullscreen: "Show the route map fullscreen",
      exitFullscreen: "Exit fullscreen",
      terrain: "Terrain view",
      viewpoint: (name: string) => `About ${name}`,
      closeViewpoint: "Close",
      directions: "Get directions",
    },
  },
  tracker: {
    data: "Gauges",
    location: "Location",
    history: "Route",
    times: "Times",
    landmarks: "Viewpoints",
    close: "Close",
  },
  sponsors: {
    open: "Sponsor",
    previous: "Previous sponsor",
    next: "Next sponsor",
    website: "Website",
    facebook: "Facebook",
    instagram: "Instagram",
    close: "Close",
  },
  cookies: {
    leave: "Leave cookies",
    signInToLeave: "Sign in to leave cookies",
    title: "Leave cookies for Santa",
    // What the visitor has left FOR SANTA so far, out of their limit. It
    // used to count the other way, the unused ones, and "left" reads as the
    // past tense of the dialog's own verb: having given all ten, "0 of 10
    // left" looked like none had been left at all.
    left: (given: number, limit: number) => `${given} of ${limit} left`,
    more: (name: string) => `One more ${name}`,
    fewer: (name: string) => `One fewer ${name}`,
    noteLabel: "Note (optional)",
    noteInvalid: "Please check your note.",
    submit: (n: number) => (n === 1 ? "Leave 1 cookie" : `Leave ${n} cookies`),
    onlyLeft: (n: number) => (n === 1 ? "You only have 1 cookie left. Please pick again." : `You only have ${n} cookies left. Please pick again.`),
    thanks: (n: number) => (n === 1 ? "Thanks for the cookie." : `Thanks for the ${n} cookies.`),
    limitReached: "You have left all your cookies for this year",
    closed: "Cookies are closed for now",
    typeGone: "That cookie type is no longer active. Please pick another.",
    tooMany: (secs: number) => `Too many requests. Try again in ${secs}s.`,
    wait: (secs: number) => `Wait ${secs}s`,
    cancel: "Cancel",
    close: "Close",
    retry: "Retry",
    // Ties (site.md 9): the hidden words read after a tied cookie's name,
    // and the short visible mark beside the map tally's bracket.
    tiedFor: (rank: number) => `tied for ${ordinal(rank)}`,
    tie: "TIE",
  },
  theme: {
    picker: "Theme",
    light: "Light",
    dark: "Dark",
    system: "System",
  },
  nav: {
    more: "More",
  },
  alerts: {
    bell: "Alerts",
    bellNew: (n: number) => `Alerts, ${n} new`,
    badge: (n: number) => (n > 9 ? "9+" : String(n)),
    title: "Your alerts",
    empty: "No alerts yet",
    listHeading: "Recent alerts",
    subscribedHeading: "Alerts",
    closed: "New alert sign-ups are closed for now",
    pending: "Pending, check your email",
    active: "Active",
    ownAddressHint: "Your account address needs no confirmation email.",
    newMarker: "New",
    kindStatus: "status",
    kindUpdate: "update",
    close: "Close",
  },
  auth: {
    closed: "Sign-ups are closed for now",
    blocked: "This account cannot use the site.",
    signIn: {
      title: "Sign in",
      email: "Email",
      password: "Password",
      submit: "Sign in",
      links: {
        signUp: "Create account",
        forgot: "Forgot password",
        home: "Home",
      },
      wrongCredentials: "Wrong email or password",
      needsConfirming: "Your account needs confirming",
    },
    signUp: {
      title: "Create account",
      email: "Email",
      password: "Password",
      confirmPassword: "Confirm password",
      alerts: "Email me when Santa is scheduled and when he lifts off",
      submit: "Create account",
      links: {
        signIn: "Sign in",
        home: "Home",
      },
      alreadyExists: "That email already has an account",
      alreadyExistsSignIn: "Sign in",
      invalidEmail: "Please enter a valid email address",
      passwordTooShort: "Password must be at least 8 characters",
      passwordsDoNotMatch: "Passwords do not match",
      invalidPassword: "Password must be at least 8 characters",
      byInvitation: "Sign-up on this site is by invitation. Ask the operator to add your address.",
      blocked: "This address cannot create an account here.",
    },
    confirm: {
      title: "Confirm your account",
      hint: "We emailed you a code.",
      code: "Confirmation code",
      submit: "Confirm",
      resend: "Resend code",
      resendWait: (secs: number) => `Resend in ${secs}s`,
      confirmed: "Your account is ready",
      signInAfter: "Sign in",
      codeBad: "Please check the code",
      codeExpired: "That code has expired. Send a new one.",
      links: {
        signIn: "Sign in",
        home: "Home",
      },
    },
    forgot: {
      title: "Forgot password",
      email: "Email",
      submit: "Send code",
      emailed: "We emailed you a code.",
      links: {
        signIn: "Sign in",
        signUp: "Create account",
        home: "Home",
      },
    },
    reset: {
      title: "Reset password",
      code: "Confirmation code",
      password: "New password",
      confirmPassword: "Confirm password",
      submit: "Set password",
      changed: "Password changed",
      signInAfter: "Sign in",
      codeBad: "Please check the code",
      codeExpired: "That code has expired.",
      links: {
        signIn: "Sign in",
        home: "Home",
      },
    },
    errors: {
      tooMany: "Too many attempts, wait a minute",
      generic: "Something went wrong. Please try again.",
    },
  },
} as const;
