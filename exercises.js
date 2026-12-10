// =====================================================================
//  exercises.js  ·  오늘 여러분이 고치는 파일은 이 파일 하나입니다.
//  기획서의 "운동 3가지와 성공 기준"과 "피드백"을 여기에 옮깁니다.
//  글자( " " 안)와 숫자만 바꾸고, 쉼표(,)와 괄호({ } [ ])는 지우지 마세요.
// =====================================================================

// ---------- 1. 앱 전체 설정 (기획서 1번 앱 이름, 6번 피드백) ----------
export const APP = {
  title: "○○○ 치료사의 구강안면운동 코치",   // 앱 이름 (실명 대신 이니셜·별명 권장)
  fontSize: 28,                              // 기본 글자 크기(px). 기획서의 '글자 크기'
  successText: "잘하셨어요!",                 // 1회 성공했을 때 크게 뜨는 문구
  almostText: "조금만 더 버텨 보세요",          // 목표에 닿았다가 유지 시간 전에 내려갔을 때
  successSound: true,                        // 성공할 때 소리 (true: 켬, false: 끔)
  successColor: "#1E7B45",                   // 성공할 때 화면 테두리 색
  encourage: "오늘도 해내셨어요",              // 결과 화면의 격려 문구
};

// ---------- 2. 운동 목록 (기획서 4번 운동 3가지와 성공 기준) ----------
//  name      : 화면에 보이는 운동 이름
//  guide     : 환자에게 보여 줄 안내 문구 (20자 이내 권장)
//  key       : 사용할 표정 수치 이름 (아래 '운동 메뉴'에서 그대로 복사)
//              양쪽을 함께 쓰려면 ["mouthSmileLeft", "mouthSmileRight"] 처럼 두 개
//  target    : 목표 수치 (0~1). 이 값 이상이면 '목표 도달'
//  relax     : 이완 기준 (0~1). 이 값 아래로 내려가야 다음 횟수를 셉니다
//  holdSec   : 유지 시간(초). 목표 이상을 이만큼 유지하면 성공 1회
//  reps      : 반복 횟수. 성공을 이만큼 채우면 다음 운동으로
//
//  ※ 숫자는 폰 화면 아래 '목표치 조절'에서 먼저 바꿔 보고, 정한 값만 여기에 적습니다.

export const EXERCISES = [
  {
    name: "입 크게 벌리기",
    guide: "아~ 하고 크게 벌리세요",
    key: "jawOpen",
    target: 0.5,
    relax: 0.25,
    holdSec: 3,
    reps: 5,
  },
  {
    name: "미소 짓기",
    guide: "입꼬리를 올려 웃어 보세요",
    key: ["mouthSmileLeft", "mouthSmileRight"],
    target: 0.5,
    relax: 0.2,
    holdSec: 3,
    reps: 5,
  },
  {
    name: "입술 오므리기",
    guide: "뽀뽀하듯 '우' 하세요",
    key: "mouthPucker",
    target: 0.6,
    relax: 0.3,
    holdSec: 3,
    reps: 5,
  },
];

// ---------- 참고: 운동 메뉴와 표정 수치 이름 ----------
//  입 크게 벌리기       jawOpen
//  미소 짓기            mouthSmileLeft / mouthSmileRight   (한쪽만: 환측 이름 하나만)
//  입술 오므리기         mouthPucker
//  입술 다물어 누르기     mouthPressLeft / mouthPressRight
//  입꼬리 옆으로 당기기   mouthLeft / mouthRight            (Left·Right는 대상자 본인 기준)
//  눈썹 올리기           browInnerUp
//  눈 꼭 감기            eyeBlinkLeft / eyeBlinkRight      (눈을 감으면 화면이 안 보이니 소리를 켜 두세요)
//  볼 부풀리기           cheekPuff                         (인식이 불안정할 수 있음)
//
//  Left / Right는 화면이 아니라 '대상자 본인'의 왼쪽·오른쪽입니다.
