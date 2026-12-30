from collections import deque
import numpy as np
from sklearn.ensemble import IsolationForest

class RollingAnomalyDetector:
    def __init__(self, window_size: int = 200):
        self.history = deque(maxlen=window_size)
        self.model = IsolationForest(contamination=0.05, random_state=42)

    def score(self, latency_ms: float, error_rate: float, cpu_pct: float) -> dict:
        features = [latency_ms, error_rate * 100.0, cpu_pct]
        slo_breach = latency_ms > 1200.0 or error_rate > 0.05 or cpu_pct > 90.0

        ml_outlier = False
        if len(self.history) >= 30:
            X = np.array(self.history)
            self.model.fit(X)
            pred = self.model.predict(np.array([features]))[0]
            ml_outlier = bool(pred == -1)

        self.history.append(features)

        severity = "none"
        if slo_breach and ml_outlier:
            severity = "critical"
        elif slo_breach or ml_outlier:
            severity = "high"

        return {
            "is_anomaly": severity != "none",
            "severity": severity,
            "slo_breach": slo_breach,
            "ml_outlier": ml_outlier,
            "window_samples": len(self.history),
        }
