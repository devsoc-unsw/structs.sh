import { Link } from 'react-router-dom';
import { ArrowRightIcon } from '@/ui/icons';
import landing from './Landing.module.css';
import styles from './CrumbsPromo.module.css';

const CrumbsPromo = () => (
  <section aria-labelledby="crumbs-promo-title" className={styles.promo}>
    <div className={`${landing.wrap} ${styles.row}`}>
      <div className={styles.copy}>
        <h2 id="crumbs-promo-title" className={landing.sectionTitle}>
          Structs CRUMBS
        </h2>
        <p className={styles.acronym}>
          <b>C</b>oding <b>R</b>iddles <b>U</b>sing/<b>M</b>anipulating <b>B</b>asic <b>S</b>
          tructures
        </p>
        <p className={styles.text}>Test your understanding of algorithms each day.</p>
      </div>
      <Link to="/crumbs" className={`${landing.primary} ${styles.action}`}>
        Play today’s crumb
        <ArrowRightIcon size={18} />
      </Link>
    </div>
  </section>
);

export default CrumbsPromo;
