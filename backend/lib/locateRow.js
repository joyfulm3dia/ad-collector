// 수정·삭제할 시트 행을 찾는다.
//
// 행 번호(rowNumber)만으로 찾으면, 목록을 보는 사이 다른 사람이 위쪽 행을 지웠을 때
// 번호가 밀려서 엉뚱한 글을 지우거나 고치게 된다. 그래서 화면이 알고 있던 '기록 일시'(날짜 칸,
// 밀리초 단위 ISO 문자열이라 사실상 글마다 고유)를 함께 받아 "내가 보던 그 글이 맞는지" 확인한다.
//
// - regDate 가 있으면: 같은 기록 일시를 가진 행을 찾는다. 여러 개면 행 번호가 맞는 쪽, 없으면 null.
// - regDate 가 없으면(구버전 화면·기록 일시가 빈 수기 입력 행): 행 번호로만 찾는다.
// null 이면 "이미 지워졌거나 바뀐 글" — 호출한 쪽이 404 로 응답한다.
function locateRow(rows, id, regDate) {
  if (regDate) {
    const same = rows.filter((r) => r.get('날짜') === regDate);
    if (same.length === 1) return same[0];
    if (same.length > 1) return same.find((r) => r.rowNumber === id) ?? null;
    return null;
  }
  return rows.find((r) => r.rowNumber === id) ?? null;
}

module.exports = { locateRow };
