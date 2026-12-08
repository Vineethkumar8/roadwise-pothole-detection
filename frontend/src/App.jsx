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

function toBasicAuthorization(username, password) {
  const bytes = new TextEncoder().encode(`${username}:${password}`);
  let binary = "";
  bytes.forEach((byte) => { binary += String.fromCharCode(byte); });
  return `Basic ${window.btoa(binary)}`;
}

function App() {
  const [activeTab, setActiveTab] = useState("Overview");
  const [authUser, setAuthUser] = useState(null);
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
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const fileRef = useRef(null);
  const apiCredentialsRef = useRef(null);
  const imageUrlsRef = useRef(new Map());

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
      imageUrls.forEach((url) => URL.revokeObjectURL(url));
    };
  }, []);

  function getApiAuthorization() {
    if (!apiCredentialsRef.current) {
      throw new Error("Please sign in to continue.");
    }
    const { username, password } = apiCredentialsRef.current;
    return toBasicAuthorization(username, password);
  }

  async function loadCurrentUser(username, password) {
    const authorization = toBasicAuthorization(username, password);
    const response = await fetch("/api/auth/me", { headers: { Authorization: authorization } });
    if (!response.ok) throw new Error(response.status === 401 ? "Username or password is incorrect." : `Sign in failed (${response.status}).`);
    const user = await response.json();
    apiCredentialsRef.current = { username, password };
    setAuthUser(user);
    setAuthUsername("");
    setAuthPassword("");
    setAuthError("");
    setActiveTab("Overview");
    return user;
  }

  async function handleAuthSubmit(event) {
    event.preventDefault();
    if (authBusy) return;
    setAuthBusy(true);
    setAuthError("");
    try {
      if (authMode === "register") {
        const csrfResponse = await fetch("/api/auth/csrf");
        if (!csrfResponse.ok) throw new Error(`Could not start registration (${csrfResponse.status}).`);
        const csrf = await csrfResponse.json();
        const registration = await fetch("/api/auth/register", {
          method: "POST",
          headers: { "Content-Type": "application/json", [csrf.headerName]: csrf.token },
          body: JSON.stringify({ username: authUsername, password: authPassword }),
        });
        if (!registration.ok) {
          const body = await registration.json().catch(() => ({}));
          throw new Error(body.detail || body.message || (registration.status === 409 ? "That username is already in use." : `Could not create account (${registration.status}).`));
        }
      }
      const user = await loadCurrentUser(authUsername, authPassword);
      const authorization = toBasicAuthorization(authUsername, authPassword);
      const response = await fetch("/api/reports", { headers: { Authorization: authorization } });
      if (response.ok) {
        const items = await response.json();
        setReports(Array.isArray(items) ? items : []);
        setReportsLoaded(true);
        await loadReportImages(Array.isArray(items) ? items : [], authorization);
      }
      setAuthPassword("");
      setAuthUser(user);
    } catch (error) {
      apiCredentialsRef.current = null;
      setAuthUser(null);
      setAuthError(error.message || "Could not sign in. Try again.");
    } finally {
      setAuthBusy(false);
    }
  }

  function logout() {
    apiCredentialsRef.current = null;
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

  async function loadReportImages(items, authorization) {
    const missingImages = items.filter((report) => report.imageUrl && !imageUrlsRef.current.has(report.id));
    const results = await Promise.all(missingImages.map(async (report) => {
      try {
        const response = await fetch(report.imageUrl, { headers: { Authorization: authorization } });
        if (!response.ok) return null;
        const imageUrl = URL.createObjectURL(await response.blob());
        imageUrlsRef.current.set(report.id, imageUrl);
        return [report.id, imageUrl];
      } catch {
        return null;
      }
    }));
    const loaded = Object.fromEntries(results.filter(Boolean));
    if (Object.keys(loaded).length) setReportImages((current) => ({ ...current, ...loaded }));
  }

  async function loadReports() {
    try {
      const authorization = getApiAuthorization();
      const response = await fetch("/api/reports", { headers: { Authorization: authorization } });
      if (!response.ok) {
        if (response.status === 401) apiCredentialsRef.current = null;
        throw new Error(`Could not load reports (${response.status}).`);
      }
      const items = await response.json();
      const safeItems = Array.isArray(items) ? items : [];
      setReports(safeItems);
      setReportsLoaded(true);
      await loadReportImages(safeItems, authorization);
    } catch (error) {
      setNotice(error.message || "Could not load reports.");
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
      const authorization = getApiAuthorization();
      const csrfResponse = await fetch("/api/reports/csrf", { headers: { Authorization: authorization } });
      if (!csrfResponse.ok) {
        if (csrfResponse.status === 401) apiCredentialsRef.current = null;
        throw new Error(`Could not prepare secure upload (${csrfResponse.status}). Check your API login.`);
      }
      const csrf = await csrfResponse.json();
      const response = await fetch("/api/reports/detect", {
        method: "POST",
        headers: { Authorization: authorization, [csrf.headerName]: csrf.token },
        body,
      });
      if (!response.ok) {
        if (response.status === 401) apiCredentialsRef.current = null;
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
        </nav>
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

          <section className="reports-section">
            <div className="section-heading reports-heading"><div><span className="section-kicker">{activeTab === "Overview" ? "LATEST ACTIVITY" : "REPORT HISTORY"}</span><h2>{activeTab === "Overview" ? "Recent reports" : authUser.role === "ADMIN" ? "All community reports" : "Your submitted reports"}</h2><p>{activeTab === "Overview" ? "Your latest submissions and their analysis results." : authUser.role === "ADMIN" ? "Photos and detection details submitted by all reporters." : "Photos and details received for your submissions."}</p></div><div className="heading-actions">{activeTab === "Reports" && <button className="subtle-button" onClick={loadReports}>Refresh</button>}{activeTab === "Overview" && <button className="text-button" onClick={() => { setActiveTab("Reports"); void loadReports(); }}>View all reports <span>→</span></button>}</div></div>
            {displayedReports.length ? <div className="reports-grid">{displayedReports.map((report) => {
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
                  </div>
                  <dl className="report-facts">
                    <div><dt>Reported</dt><dd>{report.createdAt ? new Date(report.createdAt).toLocaleString() : "—"}</dd></div>
                    <div><dt>Location</dt><dd>{report.latitude != null && report.longitude != null ? <a href={`https://maps.google.com/?q=${report.latitude},${report.longitude}`} target="_blank" rel="noreferrer">{Number(report.latitude).toFixed(5)}, {Number(report.longitude).toFixed(5)} ↗</a> : "Not provided"}</dd></div>
                  </dl>
                  {detections.length > 0 && <div className="detection-details"><b>Detected areas</b>{detections.map((box, index) => <span key={index}>#{index + 1} · {Math.round(box.confidence * 100)}% · {Math.round(box.xMax - box.xMin)} × {Math.round(box.yMax - box.yMin)} px</span>)}</div>}
                  {report.status === "DETECTION_UNAVAILABLE" && <p className="report-note">The report was saved, but the detection service did not return a result.</p>}
                  {!report.detected && report.status !== "DETECTION_UNAVAILABLE" && <p className="report-note">No pothole was found above the model’s confidence threshold.</p>}
                </div>
              </article>;
            })}</div> : <div className="empty-reports"><span className="empty-icon"><PinIcon/></span><strong>{reportsLoaded ? "No reports yet" : "Load your reports to get started"}</strong><p>{reportsLoaded ? "Your submitted road photos and detection results will appear here." : "Open report history to fetch saved submissions from the backend."}</p><div className="empty-actions"><button className="primary-button" onClick={openCamera}>Create a report <span>→</span></button>{!reportsLoaded && <button className="subtle-button" onClick={loadReports}>Load reports</button>}</div></div>}
          </section>

          <section className="safe-tip"><span className="safe-tip-icon">✳</span><div><span className="section-kicker">BEFORE YOU REPORT</span><strong>Stop somewhere safe before taking a photo.</strong><p>Only take photos when you can do so without entering traffic or putting yourself at risk.</p></div></section>
          <footer className="footer"><span>Roadwise · Community road reports</span><span>Location is attached only when your device provides it</span></footer>
        </div>
      </section>

      {notice && <div className="toast" role="status"><span>✳</span>{notice}<button onClick={() => setNotice("")} aria-label="Dismiss">×</button></div>}
      <input ref={fileRef} type="file" accept="image/*" capture="environment" hidden onChange={onChooseFile}/>

      {cameraOpen && <div className="modal-backdrop" role="presentation" onClick={(event) => event.target === event.currentTarget && !submitting && closeCamera()}><section className="camera-modal" role="dialog" aria-modal="true" aria-labelledby="camera-title">
        <div className="modal-head"><div><span className="eyebrow">STEP 1 OF 3 · CAPTURE</span><h2 id="camera-title">Add a road photo</h2></div><button className="close-button" onClick={closeCamera} disabled={submitting} aria-label="Close">×</button></div>
        <p className="camera-hint">Choose a clear image of the road hazard. Your location is included when available.</p>
        <div className="camera-view">{captured ? <img src={captured} alt="Selected road photo"/> : <><video ref={videoRef} autoPlay playsInline muted/><div className="camera-placeholder"><span>◎</span><strong>Frame the road hazard</strong><small>Keep a safe distance from traffic</small></div></>}{cameraError && <div className="camera-error">{cameraError}</div>}</div>
        <div className="location-line"><PinIcon/><span>{locationStatus}</span><i>{location ? "LOCATION READY" : "OPTIONAL"}</i></div>
        <div className="modal-actions"><button className="secondary-button" onClick={() => fileRef.current?.click()} disabled={submitting}>{captured ? "Choose another photo" : "Choose photo"}</button>{captured ? <button className="primary-button" onClick={submitReport} disabled={submitting}>{submitting ? "Analyzing…" : "Analyze photo"}<span>{submitting ? "◌" : "→"}</span></button> : <button className="primary-button" onClick={cameraError ? () => fileRef.current?.click() : captureFrame}>{cameraError ? "Choose photo" : "Take photo"}<span>{cameraError ? "→" : "◎"}</span></button>}</div>
        <p className="api-note">{submitting ? "Step 2 of 3 · Sending the image to the detection service…" : "Step 2 · The service will analyze the image after you continue."}</p>
      </section></div>}

      {resultReport && <div className="modal-backdrop result-backdrop" role="presentation" onClick={(event) => event.target === event.currentTarget && closeResult()}><section className="result-modal" role="dialog" aria-modal="true" aria-labelledby="result-title">
        <div className="modal-head"><div><span className="eyebrow">STEP 3 OF 3 · REVIEW</span><h2 id="result-title">Analysis result</h2></div><button className="close-button" onClick={closeResult} aria-label="Close">×</button></div>
        <div className="result-status"><span className={`result-status-icon ${resultReport.detected ? "found" : "clear"}`}>{resultReport.status === "DETECTION_UNAVAILABLE" ? "…" : resultReport.detected ? "!" : "✓"}</span><div><strong>{getReportTitle(resultReport)}</strong><small>{resultReport.status === "DETECTION_UNAVAILABLE" ? "The photo was saved. Detection is currently unavailable." : resultReport.detected ? "Review the highlighted area and confidence below." : "The model did not find a pothole above its threshold."}</small></div></div>
        <div className="result-photo">{resultReport.clientImage && <img src={resultReport.clientImage} alt="Submitted road photo"/>}{(resultReport.detections ?? []).length > 0 && resultReport.imageWidth > 0 && resultReport.imageHeight > 0 && <svg className="detection-overlay" viewBox={`0 0 ${resultReport.imageWidth} ${resultReport.imageHeight}`} preserveAspectRatio="xMidYMid meet">{resultReport.detections.map((box, index) => <g key={index}><rect x={box.xMin} y={box.yMin} width={box.xMax - box.xMin} height={box.yMax - box.yMin}/><text x={box.xMin} y={Math.max(16, box.yMin - 5)}>{Math.round(box.confidence * 100)}%</text></g>)}</svg>}</div>
        <div className="result-metrics"><div><span>Confidence</span><strong>{resultReport.detected ? `${Math.round(Number(resultReport.confidence) * 100)}%` : "—"}</strong></div><div><span>Detections</span><strong>{(resultReport.detections ?? []).length}</strong></div><div><span>Severity</span><strong>{resultReport.detected ? "Unassessed" : "—"}</strong></div></div>
        <div className="result-meta"><span>Report #{resultReport.id}</span><span>{resultReport.createdAt ? new Date(resultReport.createdAt).toLocaleString() : "Just now"}</span><span>{resultReport.latitude != null && resultReport.longitude != null ? `${Number(resultReport.latitude).toFixed(5)}, ${Number(resultReport.longitude).toFixed(5)}` : "Location not provided"}</span></div>
        {(resultReport.detections ?? []).length > 0 && <div className="result-detections"><strong>Detected areas</strong>{resultReport.detections.map((box, index) => <span key={index}>Area {index + 1} · {Math.round(box.confidence * 100)}% confidence · {Math.round(box.xMax - box.xMin)} × {Math.round(box.yMax - box.yMin)} px</span>)}</div>}
        <div className="result-actions"><button className="secondary-button" onClick={closeResult}>Done</button><button className="primary-button" onClick={() => { closeResult(); setActiveTab("Reports"); }}>View report history <span>→</span></button></div>
      </section></div>}
    </main>
  );
}

export default App;
