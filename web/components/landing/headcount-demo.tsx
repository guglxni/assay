"use client";

import NumberFlow from "@number-flow/react";
import { motion, useReducedMotion } from "motion/react";
import { useState } from "react";
import { dateTime, money } from "@/lib/format";
import { StateChip } from "./fact-state";
import { fetchedAt, headcountScenarios } from "./sample";
import styles from "./landing.module.css";

const options = [210, 120] as const;
type Headcount = (typeof options)[number];
const ease = [0.16, 1, 0.3, 1] as const;
const timing = { duration: 660, easing: `cubic-bezier(${ease.join(",")})` };

export function HeadcountDemo() {
  const [headcount, setHeadcount] = useState<Headcount>(210);
  const [updated, setUpdated] = useState(false);
  const reducedMotion = useReducedMotion();
  const enter = updated && !reducedMotion ? { opacity: 0, y: 16 } : false;
  const { premium, state, status, question } = headcountScenarios[headcount];

  function selectHeadcount(value: Headcount) {
    if (value === headcount) return;
    setUpdated(true);
    setHeadcount(value);
  }

  return (
    <div className={styles.demoPanel}>
      <div className={styles.demoControl}>
        <fieldset>
          <legend>Headcount the broker confirms</legend>
          <div className={styles.options}>
            {options.map((value) => (
              <label key={value} className={styles.option}>
                <input type="radio" name="sample-headcount" value={value} checked={headcount === value}
                  onChange={() => selectHeadcount(value)} />
                <span>{value} employees</span>
              </label>
            ))}
          </div>
        </fieldset>
        <button className={styles.reset} type="button" onClick={() => selectHeadcount(210)}>Reset sample</button>
      </div>
      <div className={styles.demoResult}>
        <p className={styles.srOnly} role="status">{headcount} employees. {status} Illustrative annual premium {money(premium)}. Draft broker question. {question}</p>
        <div className={styles.demoUpdate}>
          <div className={styles.demoAmount}>
            <span>Illustrative annual premium</span>
            <strong>
              <span aria-hidden="true"><NumberFlow value={premium} prefix="Rs " locales="en-IN" animated={!reducedMotion} transformTiming={timing} /></span>
              <span className={styles.srOnly}>{money(premium)}</span>
            </strong>
          </div>
          <div className={styles.demoDetails}>
            <div>
              <motion.div key={headcount} initial={enter} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.66, ease }}>
                <StateChip state={state} />
                <p>{status}</p>
              </motion.div>
              <p className={styles.sample}>Crustdata fetched <time dateTime={fetchedAt}>{dateTime(fetchedAt)} IST</time></p>
            </div>
            <div>
              <p className={styles.smallLabel}>Draft broker question</p>
              <motion.p key={headcount} initial={enter} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.66, ease, delay: 0.075 }}>{question}</motion.p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
