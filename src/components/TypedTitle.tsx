import React, { useEffect, useState } from 'react';

const FULL = 'Welcome to my library';

export const TypedTitle: React.FC = () => {
  const [count, setCount] = useState(0);

  useEffect(() => {
    if (count >= FULL.length) return;
    const timer = window.setTimeout(() => {
      setCount((c) => c + 1);
    }, 95);
    return () => window.clearTimeout(timer);
  }, [count]);

  const done = count >= FULL.length;

  return (
    <h1
      aria-label={FULL}
      className="text-2xl sm:text-4xl font-bold tracking-tight text-[#121417] leading-[1.15] min-h-[1.2em] whitespace-nowrap"
    >
      <span aria-hidden="true">
        {FULL.slice(0, count)}
        <span
          className={`inline-block w-[2px] h-[0.82em] align-middle ml-1 bg-[#121417] ${
            done ? 'animate-pulse' : 'opacity-80'
          }`}
        />
      </span>
    </h1>
  );
};
