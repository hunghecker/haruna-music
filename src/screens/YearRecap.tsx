import { useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { ArtworkThumb } from '../components/MochyIcons';
import { getRecapYears, getYearRecap } from '../services/recap';

const number = new Intl.NumberFormat('vi-VN');
function duration(seconds: number) {
  if (seconds < 60) return `${number.format(seconds)} giây`;
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor(seconds / 60) % 60;
  return [hours ? `${number.format(hours)} giờ` : '', minutes ? `${minutes} phút` : ''].filter(Boolean).join(' ');
}

export function YearRecap({ onBack }: { onBack: () => void }) {
  const [{ defaultYear, years }] = useState(getRecapYears);
  const [year, setYear] = useState(defaultYear);
  const [page, setPage] = useState(0);
  const recap = getYearRecap(year);
  const lists = [
    { label: 'Bài hát nghe nhiều nhất', items: recap.songs },
    { label: 'Nghệ sĩ nghe nhiều nhất', items: recap.artists },
    { label: 'Album nghe nhiều nhất', items: recap.albums },
  ].filter(list => list.items.length);
  const totalPages = lists.length + 2;
  const list = lists[page - 1];
  const cover = list?.items[0]?.thumbnail || recap.songs[0]?.thumbnail;
  const peak = Math.max(1, ...recap.months);

  return (
    <div className="screen haruna-recap">
      <header className="screen-header">
        <button type="button" className="icon-btn" aria-label="Về hồ sơ Haruna" onClick={onBack}><ChevronLeft /></button>
        <h1 className="screen-title">Recap năm</h1>
        <select className="mochy-select" aria-label="Năm tổng kết" value={year} onChange={event => {
          setYear(Number(event.target.value));
          setPage(0);
        }}>
          {years.map(value => <option key={value} value={value}>{value}</option>)}
        </select>
      </header>

      {!recap.seconds ? (
        <div className="center-state">
          <h2>Chưa có dữ liệu nghe nhạc năm {year}</h2>
          <p>Haruna sẽ ghi nhận bài hát bạn phát để tạo Recap.</p>
        </div>
      ) : <>
        <section className="recap-page" key={`${year}-${page}`} aria-labelledby="recap-page-heading">
          {page === 0 ? <>
            {cover && <ArtworkThumb src={cover} alt="" size={144} rounded="24px" />}
            <h2 id="recap-page-heading">Năm {year} của bạn</h2>
            <p className="recap-duration">{duration(recap.seconds)}</p>
            <p>{number.format(recap.plays)} lượt phát · {number.format(recap.songs.length)} bài · {number.format(recap.artists.length)} nghệ sĩ</p>
          </> : list ? <>
            <h2 id="recap-page-heading">{list.label}</h2>
            <ol className="recap-ranking">
              {list.items.slice(0, 5).map((item, index) => (
                <li key={index}>
                  <div>
                    <ArtworkThumb src={item.thumbnail} alt="" size={46} rounded="10px" />
                    <span>{item.title}</span>
                    <small>{duration(item.seconds)}</small>
                  </div>
                </li>
              ))}
            </ol>
          </> : <>
            <h2 id="recap-page-heading">Thời gian nghe theo tháng</h2>
            <ul className="recap-months">
              {recap.months.map((seconds, month) => (
                <li key={month} aria-label={`Tháng ${month + 1}, ${duration(seconds)}`} title={`Tháng ${month + 1} · ${duration(seconds)}`}>
                  <span className="recap-bar-wrap" aria-hidden="true">
                    <span style={{ height: `${100 * seconds / peak}%` }} />
                  </span>
                  <span aria-hidden="true">{month + 1}</span>
                </li>
              ))}
            </ul>
            {recap.streak && (
              <p><strong>{recap.streak.title}</strong> dẫn đầu {recap.streak.length} tháng liên tiếp, từ tháng {recap.streak.start + 1}.</p>
            )}
          </>}
        </section>
        <nav className="recap-controls" aria-label="Các trang Recap">
          <button type="button" className="pill-btn subtle" disabled={page === 0} onClick={() => setPage(page - 1)}>Trước</button>
          <span aria-live="polite">{page + 1} / {totalPages}</span>
          <button type="button" className="pill-btn subtle" disabled={page === totalPages - 1} onClick={() => setPage(page + 1)}>Tiếp <ChevronRight size={16} /></button>
        </nav>
      </>}
    </div>
  );
}
