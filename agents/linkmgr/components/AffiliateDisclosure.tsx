/**
 * AffiliateDisclosure — 제휴 마케팅 고지 배너 (공정거래위원회 표시 의무)
 *
 * 제휴/쿠팡 링크가 하나라도 붙는 글이라면 본문 최상단(제목 아래, 첫 문단 위)에
 * 반드시 이 컴포넌트를 렌더링한다. 작고 눈에 띄지 않는 알약(pill) 뱃지 형태라
 * 읽기 흐름을 방해하지 않고, 실제 텍스트(이미지 아님)라 검색엔진에도 자연스럽게
 * 읽히며 메타태그·구조화데이터는 전혀 건드리지 않는다.
 *
 * 사용:
 *   <AffiliateDisclosure />                 // 기본 회색
 *   <AffiliateDisclosure tone="warm" />      // 쿠팡/구매유도 글: 옅은 노랑
 */
export function AffiliateDisclosure({
  tone = "neutral",
  className = "",
}: {
  tone?: "neutral" | "warm";
  className?: string;
}) {
  const palette =
    tone === "warm"
      ? { bg: "#fffbeb", border: "#fde68a", fg: "#92400e", icon: "#d97706" }
      : { bg: "#f3f4f6", border: "#e5e7eb", fg: "#6b7280", icon: "#9ca3af" };

  return (
    <div
      role="note"
      aria-label="제휴 마케팅 고지"
      className={`inline-flex items-center gap-1.5 mb-4 px-2.5 py-1 rounded-full text-[12px] leading-tight ${className}`}
      style={{ background: palette.bg, border: `1px solid ${palette.border}`, color: palette.fg }}
    >
      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" aria-hidden="true" focusable="false" style={{ flexShrink: 0 }}>
        <circle cx="12" cy="12" r="10" stroke={palette.icon} strokeWidth="2" />
        <path d="M12 8h.01M11 11h1v5h1" stroke={palette.icon} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      <span>이 글은 제휴 마케팅을 통해 일정 수수료를 제공받을 수 있습니다</span>
    </div>
  );
}

export default AffiliateDisclosure;
