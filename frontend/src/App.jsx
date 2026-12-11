import { useEffect, useMemo, useRef, useState } from "react";
import "./App.css";

function PinIcon() {
  return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M19 10c0 5-7 11-7 11S5 15 5 10a7 7 0 1 1 14 0Z"/><circle cx="12" cy="10" r="2.3"/></svg>;
}

function CheckIcon() {
  return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12 4 4L19 6"/></svg>;
}

function RoadwiseMark() {
  return <span className="brand-mark" aria-hidden="true"><svg viewBox="0 0 40 40"><path d="M11 32c5-7 4-16 9-24M29 32c-5-7-4-16-9-24"/><path className="brand-road-center" d="M20 31c-1-5 1-10 0-15"/><circle cx="27.5" cy="10" r="3"/></svg></span>;
}

function getReportTitle(report) {
  if (report.status === "DETECTION_UNAVAILABLE") return "Detection unavailable";
  return report.detected ? "Pothole detected" : "No pothole detected";
}

function distanceBetweenMeters(first, second) {
  const radians = (degrees) => degrees * Math.PI / 180;
  const latitudeDelta = radians(second.latitude - first.latitude);
  const longitudeDelta = radians(second.longitude - first.longitude);
  const value = Math.sin(latitudeDelta / 2) ** 2
    + Math.cos(radians(first.latitude)) * Math.cos(radians(second.latitude)) * Math.sin(longitudeDelta / 2) ** 2;
  return 6371000 * 2 * Math.atan2(Math.sqrt(value), Math.sqrt(1 - value));
}

function bearingBetween(first, second) {
  const radians = (degrees) => degrees * Math.PI / 180;
  const latitude1 = radians(first.latitude);
  const latitude2 = radians(second.latitude);
  const longitudeDelta = radians(second.longitude - first.longitude);
  const y = Math.sin(longitudeDelta) * Math.cos(latitude2);
  const x = Math.cos(latitude1) * Math.sin(latitude2)
    - Math.sin(latitude1) * Math.cos(latitude2) * Math.cos(longitudeDelta);
  return (Math.atan2(y, x) * 180 / Math.PI + 360) % 360;
}

function headingDifference(first, second) {
  return Math.abs(((first - second + 540) % 360) - 180);
}

async function fetchReportImageMap(items, imageUrls) {
  const missing = items.filter((report) => report.imageUrl && !imageUrls.has(report.id));
  const results = await Promise.all(missing.map(async (report) => {
    try {
      const response = await fetch(report.imageUrl);
      if (!response.ok) return null;
      const url = URL.createObjectURL(await response.blob());
      imageUrls.set(report.id, url);
      return [report.id, url];
    } catch {
      return null;
    }
  }));
  return Object.fromEntries(results.filter(Boolean));
}

function App() {
  const [activeTab, setActiveTab] = useState("Overview");
  const [selectedMapReportId, setSelectedMapReportId] = useState(null);
  const [reportFilter, setReportFilter] = useState("ALL");
  const [authUser, setAuthUser] = useState(null);
  const [authChecked, setAuthChecked] = useState(false);
  const [authMode, setAuthMode] = useState("login");
  const [authUsername, setAuthUsername] = useState("");
  const [authPassword, setAuthPassword] = useState("");
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState("");
  const [location, setLocation] = useState(null);
  const [locationStatus, setLocationStatus] = useState(() => navigator.geolocation ? "Checking location…" : "Location is not supported by this browser");
  const [cameraOpen, setCameraOpen] = useState(false);
  const [cameraError, setCameraError] = useState("");
  const [captured, setCaptured] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [reports, setReports] = useState([]);
  const [reportsLoaded, setReportsLoaded] = useState(false);
  const [reportImages, setReportImages] = useState({});
  const [resultReport, setResultReport] = useState(null);
  const [notice, setNotice] = useState("");
  const [hazardMonitoring, setHazardMonitoring] = useState(false);
  const [hazardStatus, setHazardStatus] = useState("");
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const fileRef = useRef(null);
  const imageUrlsRef = useRef(new Map());
  const hazardWatchRef = useRef(null);
  const lastMonitorPositionRef = useRef(null);
  const announcedHazardsRef = useRef(new Set());
  const monitoringRequestedRef = useRef(false);

  useEffect(() => {
    const imageUrls = imageUrlsRef.current;
    if (!navigator.geolocation) {
      return () => {
        streamRef.current?.getTracks().forEach((track) => track.stop());
        imageUrls.forEach((url) => URL.revokeObjectURL(url));
      };
    }
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        setLocation({ latitude: coords.latitude, longitude: coords.longitude });
        setLocationStatus(`${coords.latitude.toFixed(5)}, ${coords.longitude.toFixed(5)}`);
      },
      () => setLocationStatus("Location unavailable — you can still submit a photo"),
      { enableHighAccuracy: true, timeout: 8000 },
    );
    return () => {
      streamRef.current?.getTracks().forEach((track) => track.stop());
      monitoringRequestedRef.current = false;
      if (hazardWatchRef.current != null) navigator.geolocation?.clearWatch(hazardWatchRef.current);
      window.speechSynthesis?.cancel();
      imageUrls.forEach((url) => URL.revokeObjectURL(url));
    };
  }, []);

  function stopHazardMonitoring() {
    monitoringRequestedRef.current = false;
    if (hazardWatchRef.current != null) navigator.geolocation?.clearWatch(hazardWatchRef.current);
    hazardWatchRef.current = null;
    lastMonitorPositionRef.current = null;
    window.speechSynthesis?.cancel();
    setHazardMonitoring(false);
    setHazardStatus("Monitoring stopped.");
  }

  async function startHazardMonitoring() {
    if (monitoringRequestedRef.current || hazardMonitoring) return;
    if (!navigator.geolocation) {
      setHazardStatus("This browser does not provide GPS location.");
      return;
    }
    if (!window.speechSynthesis) {
      setHazardStatus("This browser does not support spoken alerts.");
      return;
    }
    window.speechSynthesis.cancel();
    window.speechSynthesis.speak(new SpeechSynthesisUtterance("Starting road hazard alerts."));
    monitoringRequestedRef.current = true;
    setHazardStatus("Loading shared pothole locations…");
    try {
      const response = await fetch("/api/reports/hazards");
      if (!response.ok) throw new Error(response.status === 401 ? "Sign in to use road alerts." : `Could not load hazard locations (${response.status}).`);
      const hazards = await response.json();
      if (!monitoringRequestedRef.current) return;
      const eligible = Array.isArray(hazards) ? hazards : [];
      if (!eligible.length) {
        monitoringRequestedRef.current = false;
        setHazardStatus("No active, located pothole reports are available yet.");
        return;
      }
      announcedHazardsRef.current.clear();
      lastMonitorPositionRef.current = null;
      setHazardMonitoring(true);
      setHazardStatus(`Monitoring ${eligible.length} reported pothole${eligible.length === 1 ? "" : "s"}. Keep this page open.`);
      hazardWatchRef.current = navigator.geolocation.watchPosition(({ coords }) => {
        const current = { latitude: coords.latitude, longitude: coords.longitude };
        setLocation(current);
        setLocationStatus(`${current.latitude.toFixed(5)}, ${current.longitude.toFixed(5)}`);
        const previous = lastMonitorPositionRef.current;
        let heading = Number.isFinite(coords.heading) ? coords.heading : null;
        if (heading == null && previous && distanceBetweenMeters(previous, current) >= 8) {
          heading = bearingBetween(previous, current);
        }
        lastMonitorPositionRef.current = current;
        const nearby = eligible
          .filter((hazard) => !announcedHazardsRef.current.has(hazard.id))
          .map((hazard) => {
            const point = { latitude: hazard.latitude, longitude: hazard.longitude };
            return { hazard, distance: distanceBetweenMeters(current, point), bearing: bearingBetween(current, point) };
          })
          .filter((item) => item.distance <= 50
            || (heading != null && item.distance <= 300 && headingDifference(heading, item.bearing) <= 65))
          .sort((first, second) => first.distance - second.distance);
        if (nearby.length) {
          const closest = nearby[0];
          announcedHazardsRef.current.add(closest.hazard.id);
          const distance = Math.max(25, Math.round(closest.distance / 25) * 25);
          const isClose = closest.distance <= 50;
          const speech = new SpeechSynthesisUtterance(isClose
            ? "Reported pothole nearby."
            : `Pothole ahead in about ${distance} metres.`);
          speech.rate = 1;
          window.speechSynthesis.cancel();
          window.speechSynthesis.speak(speech);
          setHazardStatus(isClose
            ? "Reported pothole nearby · alert spoken"
            : `Pothole ahead · approximately ${distance} m · alert spoken`);
        } else if (heading == null) {
          setHazardStatus(`GPS active · ${eligible.length} pothole${eligible.length === 1 ? "" : "s"} loaded · within 50 m can alert; move to establish direction farther away`);
        } else {
          setHazardStatus(`GPS active · ${eligible.length} reported pothole${eligible.length === 1 ? "" : "s"} checked · warnings up to 300 m`);
        }
      }, (error) => {
        monitoringRequestedRef.current = false;
        if (hazardWatchRef.current != null) navigator.geolocation.clearWatch(hazardWatchRef.current);
        hazardWatchRef.current = null;
        setHazardMonitoring(false);
        window.speechSynthesis.cancel();
        setHazardStatus(error.code === error.PERMISSION_DENIED ? "Location permission denied. Allow GPS access and start alerts again." : "Could not read GPS location. Check the phone’s location settings.");
      }, { enableHighAccuracy: true, maximumAge: 1000, timeout: 15000 });
    } catch (error) {
      monitoringRequestedRef.current = false;
      setHazardStatus(error.message || "Could not start road hazard alerts.");
    }
  }

  useEffect(() => {
    let cancelled = false;
    async function restoreSession() {
      try {
        const userResponse = await fetch("/api/auth/me");
        if (!userResponse.ok) return;
        const user = await userResponse.json();
        if (cancelled) return;
        setAuthUser(user);
        const reportsResponse = await fetch("/api/reports");
        if (!reportsResponse.ok) return;
        const items = await reportsResponse.json();
        const safeItems = Array.isArray(items) ? items : [];
        const loadedImages = await fetchReportImageMap(safeItems, imageUrlsRef.current);
        if (cancelled) {
          Object.values(loadedImages).forEach((url) => URL.revokeObjectURL(url));
          return;
        }
        setReports(safeItems);
        setReportsLoaded(true);
        if (Object.keys(loadedImages).length) setReportImages(loadedImages);
      } catch {
        // A failed session restore returns the user to the sign-in screen.
      } finally {
        if (!cancelled) setAuthChecked(true);
      }
    }
    restoreSession();
    return () => { cancelled = true; };
  }, []);

  async function handleAuthSubmit(event) {
    event.preventDefault();
    if (authBusy) return;
    setAuthBusy(true);
    setAuthError("");
    try {
      let csrfResponse = await fetch("/api/auth/csrf");
      if (!csrfResponse.ok) throw new Error(`Could not start sign in (${csrfResponse.status}).`);
      let csrf = await csrfResponse.json();
      if (authMode === "register") {
        const registration = await fetch("/api/auth/register", {
          method: "POST",
          headers: { "Content-Type": "application/json", [csrf.headerName]: csrf.token },
          body: JSON.stringify({ username: authUsername, password: authPassword }),
        });
        if (!registration.ok) {
          const body = await registration.json().catch(() => ({}));
          throw new Error(body.detail || body.message || (registration.status === 409 ? "That username is already in use." : `Could not create account (${registration.status}).`));
        }
        csrfResponse = await fetch("/api/auth/csrf");
        if (!csrfResponse.ok) throw new Error(`Could not finish registration (${csrfResponse.status}).`);
        csrf = await csrfResponse.json();
      }
      const loginResponse = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json", [csrf.headerName]: csrf.token },
        body: JSON.stringify({ username: authUsername, password: authPassword }),
      });
      if (!loginResponse.ok) {
        const body = await loginResponse.json().catch(() => ({}));
        throw new Error(body.detail || body.message || (loginResponse.status === 401 ? "Username or password is incorrect." : `Sign in failed (${loginResponse.status}).`));
      }
      const user = await loginResponse.json();
      setAuthUser(user);
      setAuthUsername("");
      setAuthPassword("");
      setAuthError("");
      setActiveTab("Overview");
      const response = await fetch("/api/reports");
      if (response.ok) {
        const items = await response.json();
        const safeItems = Array.isArray(items) ? items : [];
        setReports(safeItems);
        setReportsLoaded(true);
        const loadedImages = await fetchReportImageMap(safeItems, imageUrlsRef.current);
        if (Object.keys(loadedImages).length) setReportImages(loadedImages);
      }
    } catch (error) {
      setAuthUser(null);
      setAuthError(error.message || "Could not sign in. Try again.");
    } finally {
      setAuthBusy(false);
    }
  }

  async function logout() {
    stopHazardMonitoring();
    try {
      const csrfResponse = await fetch("/api/auth/csrf");
      if (csrfResponse.ok) {
        const csrf = await csrfResponse.json();
        await fetch("/api/auth/logout", { method: "POST", headers: { [csrf.headerName]: csrf.token } });
      }
    } catch {
      // Clear the local view even if the backend cannot be reached.
    }
    setAuthUser(null);
    setAuthUsername("");
    setAuthPassword("");
    setReports([]);
    setReportsLoaded(false);
    setReportImages({});
    imageUrlsRef.current.forEach((url) => URL.revokeObjectURL(url));
    imageUrlsRef.current.clear();
    setActiveTab("Overview");
    setResultReport(null);
  }

  async function loadReportImages(items) {
    const loaded = await fetchReportImageMap(items, imageUrlsRef.current);
    if (Object.keys(loaded).length) setReportImages((current) => ({ ...current, ...loaded }));
  }

  async function loadReports() {
    try {
      const response = await fetch("/api/reports");
      if (!response.ok) {
        throw new Error(`Could not load reports (${response.status}).`);
      }
      const items = await response.json();
      const safeItems = Array.isArray(items) ? items : [];
      setReports(safeItems);
      setReportsLoaded(true);
      await loadReportImages(safeItems);
    } catch (error) {
      setNotice(error.message || "Could not load reports.");
    }
  }

  async function updateReviewStatus(reportId, status) {
    try {
      const csrfResponse = await fetch("/api/reports/csrf");
      if (!csrfResponse.ok) throw new Error("Could not prepare secure status update.");
      const csrf = await csrfResponse.json();
      const response = await fetch(`/api/reports/${reportId}/review-status?status=${encodeURIComponent(status)}`, {
        method: "PATCH",
        headers: { [csrf.headerName]: csrf.token },
      });
      if (!response.ok) throw new Error(response.status === 403 ? "Only administrators can update report status." : `Could not update report (${response.status}).`);
      const updated = await response.json();
      setReports((items) => items.map((item) => item.id === reportId ? updated : item));
    } catch (error) {
      setNotice(error.message || "Could not update report status.");
    }
  }

  async function openCamera() {
    setCameraError("");
    setCaptured("");
    setCameraOpen(true);
    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError("Camera access needs a secure connection. Choose a photo from your device instead.");
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" } }, audio: false });
      streamRef.current = stream;
      if (videoRef.current) videoRef.current.srcObject = stream;
    } catch {
      setCameraError("Camera permission is unavailable. Choose a photo from your device instead.");
    }
  }

  function closeCamera() {
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    setCameraOpen(false);
  }

  function captureFrame() {
    const video = videoRef.current;
    if (!video?.videoWidth) return;
    const canvas = document.createElement("canvas");
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    canvas.getContext("2d").drawImage(video, 0, 0);
    setCaptured(canvas.toDataURL("image/jpeg", 0.9));
    closeCamera();
  }

  function onChooseFile(event) {
    const file = event.target.files?.[0];
    if (file) setCaptured(URL.createObjectURL(file));
    event.target.value = "";
  }

  async function submitReport() {
    if (!captured || submitting) return;
    setSubmitting(true);
    try {
      const blob = await (await fetch(captured)).blob();
      const body = new FormData();
      body.append("image", blob, "road-photo.jpg");
      if (location) {
        body.append("latitude", String(location.latitude));
        body.append("longitude", String(location.longitude));
      }
      const csrfResponse = await fetch("/api/reports/csrf");
      if (!csrfResponse.ok) {
        throw new Error(`Could not prepare secure upload (${csrfResponse.status}). Check your API login.`);
      }
      const csrf = await csrfResponse.json();
      const response = await fetch("/api/reports/detect", {
        method: "POST",
        headers: { [csrf.headerName]: csrf.token },
        body,
      });
      if (!response.ok) {
        throw new Error(response.status === 401
          ? "Login failed. Try submitting again with the configured API username and password."
          : `Report request failed (${response.status}).`);
      }
      const report = await response.json();
      if (report?.id) {
        setReports((items) => [report, ...items.filter((item) => item.id !== report.id)]);
        setReportsLoaded(true);
        setReportImages((current) => ({ ...current, [report.id]: captured }));
        setResultReport({ ...report, clientImage: captured });
      }
      closeCamera();
    } catch (error) {
      setNotice(error.message || "Could not submit the photo.");
    } finally {
      setSubmitting(false);
    }
  }

  function closeResult() {
    setResultReport(null);
    setCaptured("");
  }

  const counts = useMemo(() => ({
    total: reports.length,
    detected: reports.filter((report) => report.detected).length,
    pending: reports.filter((report) => report.status === "DETECTION_UNAVAILABLE").length,
  }), [reports]);

  const today = new Intl.DateTimeFormat(undefined, { dateStyle: "full" }).format(new Date());
  const displayedReports = activeTab === "Overview" ? reports.slice(0, 4) : reports;
  const mappedReports = reports.filter((report) => report.latitude != null && report.longitude != null);
  const selectedMapReport = mappedReports.find((report) => report.id === selectedMapReportId) ?? mappedReports[0];
  const filteredReports = reports.filter((report) => reportFilter === "ALL" || report.reviewStatus === reportFilter);
  const mapEmbedUrl = selectedMapReport
    ? `https://www.openstreetmap.org/export/embed.html?bbox=${selectedMapReport.longitude - 0.012}%2C${selectedMapReport.latitude - 0.008}%2C${selectedMapReport.longitude + 0.012}%2C${selectedMapReport.latitude + 0.008}&layer=mapnik&marker=${selectedMapReport.latitude}%2C${selectedMapReport.longitude}`
    : "";

  if (!authChecked) {
    return <main className="auth-loading"><RoadwiseMark/><span>Restoring your session…</span></main>;
  }

  if (!authUser) {
    return <main className="auth-shell">
      <section className="auth-brand-panel"><a className="brand auth-brand" href="#home"><RoadwiseMark/><span>roadwise</span></a><div className="auth-brand-copy"><span className="auth-kicker">COMMUNITY ROAD SAFETY</span><h1>Better roads start with what you notice.</h1><p>Capture a road hazard, get an image analysis, and keep the report details together.</p><div className="auth-steps"><div><span>01</span><b>Capture a photo</b></div><div><span>02</span><b>Review detection</b></div><div><span>03</span><b>Track reports</b></div></div></div><span className="auth-brand-footer">Roadwise · Road hazard reporting</span></section>
      <section className="auth-form-panel"><div className="auth-form-wrap"><div className="auth-mobile-brand"><RoadwiseMark/><b>roadwise</b></div><span className="section-kicker">{authMode === "login" ? "WELCOME BACK" : "JOIN ROADWISE"}</span><h2>{authMode === "login" ? "Sign in to your account" : "Create a reporter account"}</h2><p className="auth-description">{authMode === "login" ? "Your access level is assigned to your account." : "New accounts can submit reports and view their own history."}</p>
        <form className="auth-form" onSubmit={handleAuthSubmit}>
          <label htmlFor="auth-username">Username</label><input id="auth-username" autoComplete="username" required minLength={authMode === "register" ? 3 : undefined} maxLength="80" value={authUsername} onChange={(event) => setAuthUsername(event.target.value)} placeholder="Enter your username"/>
          <div className="auth-password-label"><label htmlFor="auth-password">Password</label>{authMode === "register" && <small>At least 8 characters</small>}</div><input id="auth-password" type="password" autoComplete={authMode === "login" ? "current-password" : "new-password"} required minLength={authMode === "register" ? 8 : undefined} maxLength="100" value={authPassword} onChange={(event) => setAuthPassword(event.target.value)} placeholder={authMode === "register" ? "Create a password" : "Enter your password"}/>
          {authError && <div className="auth-error" role="alert">{authError}</div>}
          <button className="primary-button auth-submit" type="submit" disabled={authBusy}>{authBusy ? "Please wait…" : authMode === "login" ? "Sign in" : "Create account"}<span>→</span></button>
        </form>
        <div className="auth-switch">{authMode === "login" ? <>New to Roadwise? <button onClick={() => { setAuthMode("register"); setAuthError(""); }}>Create a reporter account</button></> : <>Already have an account? <button onClick={() => { setAuthMode("login"); setAuthError(""); }}>Sign in</button></>}</div>
        <div className="auth-admin-note"><span>✳</span><p>Administrator accounts are provisioned by the system operator. Reporter registration does not grant admin access.</p></div>
      </div></section>
    </main>;
  }

  return (
    <main className="app-shell">
      <aside className="sidebar">
        <a className="brand" href="#home" aria-label="Roadwise home"><RoadwiseMark/><span>roadwise</span></a>
        <div className="workspace-label">WORKSPACE</div>
        <nav className="side-nav" aria-label="Main navigation">
          <button className={activeTab === "Overview" ? "side-link selected" : "side-link"} onClick={() => setActiveTab("Overview")}><span className="nav-icon">⌂</span><span>Dashboard</span></button>
          <button className={activeTab === "Reports" ? "side-link selected" : "side-link"} onClick={() => { setActiveTab("Reports"); void loadReports(); }}><span className="nav-icon">⌖</span><span>{authUser.role === "ADMIN" ? "All reports" : "My reports"}</span></button>
          <button className={activeTab === "Map" ? "side-link selected" : "side-link"} onClick={() => { setActiveTab("Map"); void loadReports(); }}><span className="nav-icon">⌖</span><span>Map</span></button>
        </nav>
        <button className="mobile-logout" onClick={logout} aria-label="Sign out"><span className="nav-icon">↪</span><span>Sign out</span></button>
        <div className="sidebar-spacer" />
        <div className="help-card"><div className="help-icon">✳</div><strong>See a road hazard?</strong><p>Start a report with a clear photo.</p><button onClick={openCamera}>Create a report <span>↗</span></button></div>
        <div className="profile"><span className="avatar">{authUser.role === "ADMIN" ? "A" : "◎"}</span><span><strong>{authUser.username}</strong><small>{authUser.role === "ADMIN" ? "Administrator" : "Community reporter"}</small></span><button className="logout-button" onClick={logout}>Sign out</button></div>
      </aside>

      <section className="main-column">
        <header className="topbar"><div className="breadcrumb">Roadwise <span>/</span> <b>{activeTab}</b></div><button className="top-report-button" onClick={openCamera}><span>＋</span> New report</button></header>
        <div className="content">
          <section className="page-intro">
            <div><div className="eyebrow">{today} <span className="role-label">{authUser.role === "ADMIN" ? "ADMIN WORKSPACE" : "REPORTER WORKSPACE"}</span></div><h1>{activeTab === "Overview" ? authUser.role === "ADMIN" ? "Operations dashboard" : "Your road reports" : authUser.role === "ADMIN" ? "All road reports" : "Your report history"}</h1><p>{activeTab === "Overview" ? authUser.role === "ADMIN" ? "Review community submissions and monitor detection activity." : "Capture a road issue, review the detection, and track your submissions." : authUser.role === "ADMIN" ? "Review submissions from all community reporters." : "Review the photos and analysis results you have submitted."}</p></div>
            <button className="primary-button intro-action" onClick={openCamera}><span>＋</span> Report a pothole</button>
          </section>

          <section className="hazard-alert-card" aria-label="Pothole alerts">
            <div className="hazard-alert-copy"><span className="section-kicker">ON THE ROAD</span><h2>Spoken pothole alerts</h2><p>{hazardStatus || "Get a voice warning when a previously reported pothole is up to 300 metres ahead."}</p><small>Uses GPS direction and saved reports. Keep this page open; distance and direction are estimates.</small></div>
            <button className={hazardMonitoring ? "secondary-button hazard-stop" : "primary-button"} onClick={hazardMonitoring ? stopHazardMonitoring : startHazardMonitoring}>{hazardMonitoring ? "Stop alerts" : "Start alerts"}<span>{hazardMonitoring ? "■" : "◖"}</span></button>
          </section>

          {activeTab === "Overview" && <>
            <section className="process-card" aria-label="Reporting process">
              <div className="process-heading"><div><span className="section-kicker">{authUser.role === "ADMIN" ? "ADMIN WORKFLOW" : "REPORTER WORKFLOW"}</span><h2>{authUser.role === "ADMIN" ? "Review community road reports" : "Three steps to a road report"}</h2></div><span className="process-caption">{authUser.role === "ADMIN" ? "Monitor · inspect · follow up" : "From photo to saved report"}</span></div>
              <div className="process-steps">
                <div className="process-step"><span className="process-number">01</span><span className="process-icon">◎</span><div><strong>{authUser.role === "ADMIN" ? "Review" : "Capture"}</strong><p>{authUser.role === "ADMIN" ? "Inspect the submitted road photo." : "Take a photo or choose one from your device."}</p></div></div>
                <span className="process-connector" aria-hidden="true"/>
                <div className="process-step"><span className="process-number">02</span><span className="process-icon">⌕</span><div><strong>{authUser.role === "ADMIN" ? "Verify" : "Analyze"}</strong><p>{authUser.role === "ADMIN" ? "Check confidence, location, and status." : "The detection service checks the road image."}</p></div></div>
                <span className="process-connector" aria-hidden="true"/>
                <div className="process-step"><span className="process-number">03</span><span className="process-icon"><CheckIcon/></span><div><strong>{authUser.role === "ADMIN" ? "Track" : "Review"}</strong><p>{authUser.role === "ADMIN" ? "Track the latest reports across the area." : "See the result, location, and saved report details."}</p></div></div>
              </div>
            </section>

            <section className="summary-section">
              <div className="section-heading"><div><span className="section-kicker">YOUR ACTIVITY</span><h2>Report summary</h2></div><span className="data-state">{reportsLoaded ? "Updated from reports" : "Load your saved reports to see totals"}</span></div>
              <div className="summary-grid">
                <article className="summary-card"><span className="summary-icon purple">⌖</span><div><small>Total reports</small><strong>{reportsLoaded ? counts.total : "—"}</strong><span>Saved road submissions</span></div></article>
                <article className="summary-card"><span className="summary-icon red">!</span><div><small>Potholes detected</small><strong>{reportsLoaded ? counts.detected : "—"}</strong><span>Reports with a detection</span></div></article>
                <article className="summary-card"><span className="summary-icon amber">◷</span><div><small>Needs detection</small><strong>{reportsLoaded ? counts.pending : "—"}</strong><span>Detection service unavailable</span></div></article>
              </div>
            </section>
          </>}

          {activeTab === "Map" && <section className="map-section">
            <div className="section-heading reports-heading"><div><span className="section-kicker">LOCATION VIEW</span><h2>Reports with shared locations</h2><p>Choose a report to view its approximate location on OpenStreetMap.</p></div><button className="subtle-button" onClick={loadReports}>Refresh</button></div>
            {selectedMapReport ? <div className="map-layout"><div className="map-frame"><iframe title="OpenStreetMap report location" src={mapEmbedUrl} loading="lazy"/><a href={`https://www.openstreetmap.org/?mlat=${selectedMapReport.latitude}&mlon=${selectedMapReport.longitude}#map=16/${selectedMapReport.latitude}/${selectedMapReport.longitude}`} target="_blank" rel="noreferrer">Open larger map ↗</a></div><div className="map-report-list"><strong>{mappedReports.length} located {mappedReports.length === 1 ? "report" : "reports"}</strong>{mappedReports.map((report) => <button key={report.id} className={selectedMapReport.id === report.id ? "map-report selected" : "map-report"} onClick={() => setSelectedMapReportId(report.id)}><span className={`map-report-dot ${report.detected ? "found" : "clear"}`}/><span><b>Report #{report.id}</b><small>{report.detected ? "Pothole detected" : "No pothole detected"} · {report.reviewStatus || "SUBMITTED"}</small><small>{Number(report.latitude).toFixed(5)}, {Number(report.longitude).toFixed(5)}</small></span></button>)}</div></div> : <div className="empty-reports"><strong>No reports have location data yet</strong><p>Allow location access when submitting a report, or use a device that provides GPS coordinates.</p></div>}
          </section>}

          {activeTab !== "Map" && <section className="reports-section">
            <div className="section-heading reports-heading"><div><span className="section-kicker">{activeTab === "Overview" ? "LATEST ACTIVITY" : "REPORT HISTORY"}</span><h2>{activeTab === "Overview" ? "Recent reports" : authUser.role === "ADMIN" ? "All community reports" : "Your submitted reports"}</h2><p>{activeTab === "Overview" ? "Your latest submissions and their analysis results." : authUser.role === "ADMIN" ? "Photos and detection details submitted by all reporters." : "Photos and details received for your submissions."}</p></div><div className="heading-actions">{activeTab === "Reports" && <button className="subtle-button" onClick={loadReports}>Refresh</button>}{activeTab === "Overview" && <button className="text-button" onClick={() => { setActiveTab("Reports"); void loadReports(); }}>View all reports <span>→</span></button>}</div></div>
            {activeTab === "Reports" && <div className="report-filters"><label htmlFor="report-status-filter">Filter by review status</label><select id="report-status-filter" value={reportFilter} onChange={(event) => setReportFilter(event.target.value)}><option value="ALL">All statuses</option><option value="SUBMITTED">Submitted</option><option value="REVIEWED">Reviewed</option><option value="RESOLVED">Resolved</option></select></div>}
            {(activeTab === "Overview" ? displayedReports : filteredReports).length ? <div className="reports-grid">{(activeTab === "Overview" ? displayedReports : filteredReports).map((report) => {
              const detections = report.detections ?? [];
              const image = reportImages[report.id];
              return <article className="report-card" key={report.id}>
                <div className="report-photo">
                  {image ? <img src={image} alt={`Road photo for report ${report.id}`} /> : <div className="report-photo-placeholder"><PinIcon/><span>Loading report photo…</span></div>}
                  {detections.length > 0 && report.imageWidth > 0 && report.imageHeight > 0 && <svg className="detection-overlay" viewBox={`0 0 ${report.imageWidth} ${report.imageHeight}`} preserveAspectRatio="xMidYMid meet" aria-label={`${detections.length} detection boxes`}>
                    {detections.map((box, index) => <g key={index}><rect x={box.xMin} y={box.yMin} width={box.xMax - box.xMin} height={box.yMax - box.yMin}/><text x={box.xMin} y={Math.max(16, box.yMin - 5)}>{Math.round(box.confidence * 100)}%</text></g>)}
                  </svg>}
                  <span className={`photo-status ${report.status === "DETECTION_UNAVAILABLE" ? "status-waiting" : report.detected ? "status-detected" : "status-clear"}`}>{report.status === "DETECTION_UNAVAILABLE" ? "Not analyzed" : report.detected ? "Pothole found" : "No pothole"}</span>
                </div>
                <div className="report-card-body">
                  <div className="report-card-heading"><div><span className="report-id">REPORT #{report.id}</span><h3>{getReportTitle(report)}</h3></div><span className={`report-symbol ${report.detected ? "coral" : "mint"}`}>{report.detected ? "!" : "✓"}</span></div>
                  {authUser.role === "ADMIN" && <div className="reporter-byline">Submitted by {report.reporterUsername || "Previous reporter"}</div>}
                  <div className="report-metrics">
                    {report.detected && <span>{Math.round(Number(report.confidence) * 100)}% confidence</span>}
                    <span>{detections.length} {detections.length === 1 ? "detection" : "detections"}</span>
                    {report.detected && <span>Severity unassessed</span>}
                    {report.detected && detections.length > 0 && <span>Image box {Math.round(Math.max(...detections.map((box) => box.xMax - box.xMin)))} × {Math.round(Math.max(...detections.map((box) => box.yMax - box.yMin)))} px</span>}
                  </div>
                  {report.detected && detections.length > 0 && <p className="size-explanation">Pixel dimensions show the detected image area only. Physical length and depth need calibrated camera or depth data.</p>}
                  <dl className="report-facts">
                    <div><dt>Reported</dt><dd>{report.createdAt ? new Date(report.createdAt).toLocaleString() : "—"}</dd></div>
                    <div><dt>Location</dt><dd>{report.latitude != null && report.longitude != null ? <a href={`https://maps.google.com/?q=${report.latitude},${report.longitude}`} target="_blank" rel="noreferrer">{Number(report.latitude).toFixed(5)}, {Number(report.longitude).toFixed(5)} ↗</a> : "Not provided"}</dd></div>
                  </dl>
                  <div className="review-status-row"><span>Review status</span>{authUser.role === "ADMIN" ? <select aria-label={`Review status for report ${report.id}`} value={report.reviewStatus || "SUBMITTED"} onChange={(event) => updateReviewStatus(report.id, event.target.value)}><option value="SUBMITTED">Submitted</option><option value="REVIEWED">Reviewed</option><option value="RESOLVED">Resolved</option></select> : <b>{(report.reviewStatus || "SUBMITTED").toLowerCase()}</b>}</div>
                  {detections.length > 0 && <div className="detection-details"><b>Detected areas</b>{detections.map((box, index) => <span key={index}>#{index + 1} · {Math.round(box.confidence * 100)}% · {Math.round(box.xMax - box.xMin)} × {Math.round(box.yMax - box.yMin)} px</span>)}</div>}
                  {report.status === "DETECTION_UNAVAILABLE" && <p className="report-note">The report was saved, but the detection service did not return a result.</p>}
                  {!report.detected && report.status !== "DETECTION_UNAVAILABLE" && <p className="report-note">No pothole was found above the model’s confidence threshold.</p>}
                </div>
              </article>;
            })}</div> : <div className="empty-reports"><span className="empty-icon"><PinIcon/></span><strong>{reportsLoaded ? "No reports yet" : "Load your reports to get started"}</strong><p>{reportsLoaded ? "Your submitted road photos and detection results will appear here." : "Open report history to fetch saved submissions from the backend."}</p><div className="empty-actions"><button className="primary-button" onClick={openCamera}>Create a report <span>→</span></button>{!reportsLoaded && <button className="subtle-button" onClick={loadReports}>Load reports</button>}</div></div>}
          </section>}

          <section className="safe-tip"><span className="safe-tip-icon">✳</span><div><span className="section-kicker">BEFORE YOU REPORT</span><strong>Stop somewhere safe before taking a photo.</strong><p>Only take photos when you can do so without entering traffic or putting yourself at risk.</p></div></section>
          <footer className="footer"><span>Roadwise · Community road reports</span><span>Location is attached only when your device provides it</span></footer>
        </div>
      </section>

      {notice && <div className="toast" role="status"><span>✳</span>{notice}<button onClick={() => setNotice("")} aria-label="Dismiss">×</button></div>}
      <input ref={fileRef} type="file" accept="image/*" capture="environment" hidden onChange={onChooseFile}/>

      {cameraOpen && <div className="modal-backdrop" role="presentation" onClick={(event) => event.target === event.currentTarget && !submitting && closeCamera()}><section className="camera-modal" role="dialog" aria-modal="true" aria-labelledby="camera-title">
        <div className="modal-head"><div><span className="eyebrow">NEW ROAD REPORT</span><h2 id="camera-title">Add a road photo</h2></div><button className="close-button" onClick={closeCamera} disabled={submitting} aria-label="Close">×</button></div>
        <p className="camera-hint">Choose a clear image of the road hazard. Your location is included when available.</p>
        <div className="camera-view">{captured ? <img src={captured} alt="Selected road photo"/> : <><video ref={videoRef} autoPlay playsInline muted/><div className="camera-placeholder"><span>{cameraError ? "▧" : "◎"}</span><strong>{cameraError ? "Camera unavailable" : "Frame the road hazard"}</strong><small>{cameraError ? "Choose an image from your device" : "Keep a safe distance from traffic"}</small></div></>}{cameraError && <div className="camera-error">{cameraError}</div>}</div>
        <div className="location-line"><PinIcon/><span>{locationStatus}</span><i>{location ? "LOCATION READY" : "OPTIONAL"}</i></div>
        <div className="modal-actions"><button className="secondary-button" onClick={() => fileRef.current?.click()} disabled={submitting}>{captured ? "Choose another photo" : "Choose from device"}</button>{captured ? <button className="primary-button" onClick={submitReport} disabled={submitting}>{submitting ? "Analyzing…" : "Analyze photo"}<span>{submitting ? "◌" : "→"}</span></button> : <button className="primary-button" onClick={cameraError ? openCamera : captureFrame} disabled={submitting}>{cameraError ? "Try camera again" : "Capture photo"}<span>{cameraError ? "↻" : "◎"}</span></button>}</div>
        <p className="api-note">{submitting ? "Analyzing your photo and saving the report…" : "Your photo will be checked for visible road hazards."}</p>
      </section></div>}

      {resultReport && <div className="modal-backdrop result-backdrop" role="presentation" onClick={(event) => event.target === event.currentTarget && closeResult()}><section className="result-modal" role="dialog" aria-modal="true" aria-labelledby="result-title">
        <div className="modal-head"><div><span className="eyebrow">REPORT RESULT</span><h2 id="result-title">Analysis result</h2></div><button className="close-button" onClick={closeResult} aria-label="Close">×</button></div>
        <div className="result-status"><span className={`result-status-icon ${resultReport.detected ? "found" : "clear"}`}>{resultReport.status === "DETECTION_UNAVAILABLE" ? "…" : resultReport.detected ? "!" : "✓"}</span><div><strong>{getReportTitle(resultReport)}</strong><small>{resultReport.status === "DETECTION_UNAVAILABLE" ? "The photo was saved. Detection is currently unavailable." : resultReport.detected ? "Review the highlighted area and confidence below." : "The model did not find a pothole above its threshold."}</small></div></div>
        <div className="result-photo">{resultReport.clientImage && <img src={resultReport.clientImage} alt="Submitted road photo"/>}{(resultReport.detections ?? []).length > 0 && resultReport.imageWidth > 0 && resultReport.imageHeight > 0 && <svg className="detection-overlay" viewBox={`0 0 ${resultReport.imageWidth} ${resultReport.imageHeight}`} preserveAspectRatio="xMidYMid meet">{resultReport.detections.map((box, index) => <g key={index}><rect x={box.xMin} y={box.yMin} width={box.xMax - box.xMin} height={box.yMax - box.yMin}/><text x={box.xMin} y={Math.max(16, box.yMin - 5)}>{Math.round(box.confidence * 100)}%</text></g>)}</svg>}</div>
        <div className="result-metrics"><div><span>Confidence</span><strong>{resultReport.detected ? `${Math.round(Number(resultReport.confidence) * 100)}%` : "—"}</strong></div><div><span>Detections</span><strong>{(resultReport.detections ?? []).length}</strong></div><div><span>Severity</span><strong>{resultReport.detected ? "Unassessed" : "—"}</strong></div></div>
        {(resultReport.detections ?? []).length > 0 && <p className="size-explanation result-size-note">Visible image box: {Math.round(Math.max(...resultReport.detections.map((box) => box.xMax - box.xMin)))} × {Math.round(Math.max(...resultReport.detections.map((box) => box.yMax - box.yMin)))} pixels. This does not measure real-world length or depth.</p>}
        <div className="result-meta"><span>Report #{resultReport.id}</span><span>{resultReport.createdAt ? new Date(resultReport.createdAt).toLocaleString() : "Just now"}</span><span>{resultReport.latitude != null && resultReport.longitude != null ? `${Number(resultReport.latitude).toFixed(5)}, ${Number(resultReport.longitude).toFixed(5)}` : "Location not provided"}</span></div>
        {(resultReport.detections ?? []).length > 0 && <div className="result-detections"><strong>Detected areas</strong>{resultReport.detections.map((box, index) => <span key={index}>Area {index + 1} · {Math.round(box.confidence * 100)}% confidence · {Math.round(box.xMax - box.xMin)} × {Math.round(box.yMax - box.yMin)} px</span>)}</div>}
        <div className="result-actions"><button className="secondary-button" onClick={closeResult}>Done</button><button className="primary-button" onClick={() => { closeResult(); setActiveTab("Reports"); }}>View report history <span>→</span></button></div>
      </section></div>}
    </main>
  );
}

export default App;
