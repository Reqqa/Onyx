import { useState } from 'react';
import './App.css';

function App() {
  const [protectionOn, setProtectionOn] = useState(true);

  const compliance = 57; // % — mirrors dashboard's System Posture
  const radius = 24;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference * (1 - compliance / 100);

  return (
    <div className="popup">
      <div className="popup-header">
        <div className="brand">
          <span className="brand-mark">ONYX</span>
        </div>
        <div className="live-tag">
          <span className={`status-dot ${protectionOn ? '' : 'off'}`} />
          {protectionOn ? 'LIVE' : 'PAUSED'}
        </div>
      </div>

      <div className="posture-card">
        <div className="posture-ring">
          <svg width="56" height="56" viewBox="0 0 56 56">
            <circle className="posture-ring-track" cx="28" cy="28" r={radius} />
            <circle
              className="posture-ring-value"
              cx="28"
              cy="28"
              r={radius}
              strokeDasharray={circumference}
              strokeDashoffset={dashOffset}
            />
          </svg>
          <div className="posture-ring-label">{compliance}%</div>
        </div>
        <div className="posture-text">
          <p className="posture-title">57 active threats</p>
          <p className="posture-sub">{compliance}% compliant · 231 intercepted</p>
        </div>
      </div>

      <div className="stat-grid">
        <div className="stat-cell blocked">
          <span className="stat-value">82</span>
          <span className="stat-label">Blocked</span>
        </div>
        <div className="stat-cell modified">
          <span className="stat-value">9</span>
          <span className="stat-label">Modified</span>
        </div>
        <div className="stat-cell overrides">
          <span className="stat-value">69</span>
          <span className="stat-label">Overrides</span>
        </div>
      </div>

      <div className="toggle-row">
        <div>
          <div className="toggle-label">Protection</div>
          <div className="toggle-sub">Scan prompts before they send</div>
        </div>
        <label className="switch">
          <input
            type="checkbox"
            checked={protectionOn}
            onChange={() => setProtectionOn((v) => !v)}
          />
          <span className="slider" />
        </label>
      </div>

      <button className="footer-btn" onClick={() => window.open('http://localhost:3001', '_blank')}>
        Open Dashboard
      </button>
      <a className="footer-link" href="#" onClick={(e) => e.preventDefault()}>
        Report an issue
      </a>
    </div>
  );
}

export default App;
