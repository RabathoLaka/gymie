import React, { useEffect } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { ArrowRight } from 'lucide-react';
import { BRAND_ASSETS } from '../data/gymieData';

interface SplashScreenProps {
  onDismiss: () => void;
  subtitle?: string;
}

export const SplashScreen: React.FC<SplashScreenProps> = ({onDismiss, subtitle}) => {
  const reduced = useReducedMotion();
  useEffect(() => {
    const timer = window.setTimeout(onDismiss, reduced ? 180 : 1200);
    return () => window.clearTimeout(timer);
  }, [onDismiss, reduced]);

  return <motion.button
    type="button" aria-label="Enter Gymie" onClick={onDismiss}
    className="gy-launch" initial={false} exit={{opacity:0}} transition={{duration:reduced?0:.16}}>
    <motion.span className="gy-lockup" initial={reduced?false:{opacity:.35,y:6}}
      animate={{opacity:1,y:0}} transition={{duration:.28}}>
      <img src={BRAND_ASSETS.logo} alt="" width="58" height="58"/>
      <span>Gymie<span className="text-gymie-accent">.</span></span>
    </motion.span>
    {subtitle && <span className="gy-launch-subtitle">{subtitle}</span>}
    <span className="gy-launch-foot" aria-hidden="true">
      <span className="gy-launch-line"><motion.span initial={{scaleX:reduced?1:0}} animate={{scaleX:1}} transition={{duration:reduced?0:1.1}}/></span>
      <span>Tap to enter <ArrowRight size={16}/></span>
    </span>
  </motion.button>;
};
