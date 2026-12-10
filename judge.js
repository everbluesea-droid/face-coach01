// judge.js · 반복 판정 엔진 (손대지 않는 파일)
// 대기 → (목표 이상) 유지 중 → (유지 시간 충족) 성공 +1 → (이완 기준 아래) 대기
// 유지 중에 목표 아래로 내려가면 유지 시간은 0으로 돌아갑니다.

export class RepJudge {
  constructor(cfg) {
    this.setConfig(cfg);
    this.reset();
  }

  setConfig({ target, relax, holdSec, reps }) {
    this.target = Number(target);
    this.relax = relax == null ? this.target * 0.5 : Math.min(Number(relax), this.target);
    this.holdMs = Number(holdSec) * 1000;
    this.reps = Number(reps);
  }

  reset() {
    this.state = "ready";      // ready | holding | waitRelax | done
    this.holdStart = null;
    this.count = 0;
    this.max = 0;
    this.holds = [];           // 실제로 목표 이상을 유지한 시간(ms) 기록
  }

  _closeHold(t) {
    if (this.holdStart != null) {
      this.holds.push(t - this.holdStart);
      this.holdStart = null;
    }
  }

  // value: 0~1, faceVisible: 얼굴이 보이는지, t: 시각(ms)
  update(value, faceVisible, t) {
    const events = [];
    if (this.state === "done") return { events, holdMs: 0 };

    if (!faceVisible) {
      if (this.state === "holding") events.push("lost");
      if (this.state === "waitRelax") this._closeHold(t);
      this.holdStart = null;
      if (this.state === "holding") this.state = "ready";
      return { events, holdMs: 0 };
    }

    if (value > this.max) this.max = value;

    if (this.state === "ready") {
      if (value >= this.target) {
        this.state = "holding";
        this.holdStart = t;
      }
    } else if (this.state === "holding") {
      if (value < this.target) {
        this.state = "ready";
        this.holdStart = null;
        events.push("dropped");
      } else if (t - this.holdStart >= this.holdMs) {
        this.count += 1;
        events.push("success");
        if (this.count >= this.reps) {
          this._closeHold(t);
          this.state = "done";
          events.push("done");
        } else {
          this.state = "waitRelax";
        }
      }
    } else if (this.state === "waitRelax") {
      if (value < this.target) this._closeHold(t);
      if (value <= this.relax) this.state = "ready";
    }

    const holdMs = this.state === "holding" ? t - this.holdStart : 0;
    return { events, holdMs };
  }

  summary() {
    const avg = this.holds.length ? this.holds.reduce((a, b) => a + b, 0) / this.holds.length : 0;
    return {
      max: Math.round(this.max * 100) / 100,
      success: this.count,
      avgHoldSec: Math.round(avg / 100) / 10,
    };
  }
}
