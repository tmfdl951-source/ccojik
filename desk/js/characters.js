/* 캐릭터 SVG (라인 일러스트).
   실제 캐릭터 에셋이 준비되면 draw() 가 <img> 를 반환하도록 바꾸기만 하면 된다. */
(function (DESK) {
  'use strict';

  const LIST = [
    { key: 'cat', name: '고양이' },
    { key: 'rabbit', name: '토끼' },
    { key: 'bear', name: '곰' },
    { key: 'hamster', name: '햄스터' },
    { key: 'chick', name: '병아리' },
  ];

  const L = 'var(--char-line)';
  const FILL = 'var(--char-fill)';
  const BODY = 'var(--char-body)';

  // 동물별 귀/부속 (머리 뒤에 깔린다)
  const EARS = {
    cat:
      '<path d="M29 34 L26 15 L44 26 Z" fill="' + FILL + '" stroke="' + L + '" stroke-width="2.2" stroke-linejoin="round"/>' +
      '<path d="M71 34 L74 15 L56 26 Z" fill="' + FILL + '" stroke="' + L + '" stroke-width="2.2" stroke-linejoin="round"/>',
    rabbit:
      '<ellipse cx="40" cy="17" rx="7" ry="18" fill="' + FILL + '" stroke="' + L + '" stroke-width="2.2" transform="rotate(-10 40 17)"/>' +
      '<ellipse cx="60" cy="17" rx="7" ry="18" fill="' + FILL + '" stroke="' + L + '" stroke-width="2.2" transform="rotate(10 60 17)"/>',
    bear:
      '<circle cx="30" cy="29" r="10" fill="' + FILL + '" stroke="' + L + '" stroke-width="2.2"/>' +
      '<circle cx="70" cy="29" r="10" fill="' + FILL + '" stroke="' + L + '" stroke-width="2.2"/>',
    hamster:
      '<circle cx="32" cy="29" r="8" fill="' + FILL + '" stroke="' + L + '" stroke-width="2.2"/>' +
      '<circle cx="68" cy="29" r="8" fill="' + FILL + '" stroke="' + L + '" stroke-width="2.2"/>',
    chick:
      '<path d="M50 23 q5 -9 -2 -12 q10 1 7 12 Z" fill="' + FILL + '" stroke="' + L + '" stroke-width="2.2" stroke-linejoin="round"/>',
  };

  // 머리 위에 덧그리는 요소 (볼·부리 등)
  const EXTRA = {
    cat: '',
    rabbit: '',
    bear: '',
    hamster:
      '<circle cx="26" cy="55" r="8" fill="' + BODY + '" opacity="0.75"/>' +
      '<circle cx="74" cy="55" r="8" fill="' + BODY + '" opacity="0.75"/>',
    chick: '<path d="M45.5 55 L54.5 55 L50 62 Z" fill="#E8B36A" stroke="' + L + '" stroke-width="1.6" stroke-linejoin="round"/>',
  };

  const blush =
    '<circle cx="31" cy="56" r="4.5" fill="' + BODY + '" opacity="0.9"/>' +
    '<circle cx="69" cy="56" r="4.5" fill="' + BODY + '" opacity="0.9"/>';

  const stroke = 'fill="none" stroke="' + L + '" stroke-width="2.2" stroke-linecap="round"';

  // 표정: 오전 멀쩡 / 점심 전 배고픔 / 오후 졸림 / 퇴근 직전 신남 / 야근 지침
  const FACES = {
    fine:
      '<circle cx="41" cy="46" r="3.2" fill="' + L + '"/><circle cx="59" cy="46" r="3.2" fill="' + L + '"/>' +
      '<path d="M44.5 56 q5.5 5 11 0" ' + stroke + '/>',
    hungry:
      blush +
      '<circle cx="41" cy="46" r="3.2" fill="' + L + '"/><circle cx="59" cy="46" r="3.2" fill="' + L + '"/>' +
      '<ellipse cx="50" cy="57" rx="3.6" ry="4.4" fill="' + L + '" opacity="0.8"/>',
    sleepy:
      '<path d="M36.5 46 q4.5 4.5 9 0" ' + stroke + '/><path d="M54.5 46 q4.5 4.5 9 0" ' + stroke + '/>' +
      '<path d="M46 57 q4 3.5 8 0" ' + stroke + '/>' +
      '<circle cx="79" cy="27" r="2.4" fill="' + L + '" opacity="0.4"/>' +
      '<circle cx="86" cy="18" r="3.4" fill="' + L + '" opacity="0.25"/>',
    happy:
      blush +
      '<path d="M36.5 48 q4.5 -6 9 0" ' + stroke + '/><path d="M54.5 48 q4.5 -6 9 0" ' + stroke + '/>' +
      '<path d="M43 54 q7 10 14 0 Z" fill="' + L + '" opacity="0.72"/>',
    tired:
      '<path d="M36.5 45 h9" ' + stroke + '/><path d="M54.5 45 h9" ' + stroke + '/>' +
      '<path d="M43.5 58 q3.2 -3.4 6.5 0 q3.2 3.4 6.5 0" ' + stroke + '/>' +
      '<path d="M41 52 v5" stroke="' + L + '" stroke-width="1.6" stroke-linecap="round" opacity="0.35"/>',
  };

  function draw(animal, mood) {
    const key = EARS[animal] ? animal : 'cat';
    const face = FACES[mood] ? mood : 'fine';
    return (
      '<svg viewBox="0 0 100 112" role="img" aria-hidden="true" focusable="false">' +
      '<ellipse cx="50" cy="106" rx="25" ry="4" fill="' + L + '" opacity="0.1"/>' +
      '<rect x="32" y="70" width="36" height="34" rx="16" fill="' + BODY + '" stroke="' + L + '" stroke-width="2.2"/>' +
      EARS[key] +
      '<circle cx="50" cy="48" r="26" fill="' + FILL + '" stroke="' + L + '" stroke-width="2.4"/>' +
      EXTRA[key] +
      FACES[face] +
      '</svg>'
    );
  }

  DESK.characters = { LIST, draw };
})(window.DESK);
