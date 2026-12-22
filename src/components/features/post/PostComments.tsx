'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

type UtterancesTheme = 'github-dark' | 'github-light';

interface PostCommentsProps {
  slug: string;
}

const PostComments = ({ slug }: PostCommentsProps) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const [currentTheme, setCurrentTheme] = useState<UtterancesTheme>('github-light');

  const resolveTheme = useCallback(
    (): UtterancesTheme =>
      document.documentElement.classList.contains('dark') ? 'github-dark' : 'github-light',
    []
  );

  const mountUtterances = useCallback(
    (theme: UtterancesTheme) => {
      if (!containerRef.current) return;

      const container = containerRef.current;
      container.replaceChildren();

      const script = document.createElement('script');
      script.src = 'https://utteranc.es/client.js';
      script.async = true;
      script.setAttribute('repo', 'kir4che/kir4che-blog-comments');
      script.setAttribute('issue-term', slug);
      script.setAttribute('label', 'comment');
      script.setAttribute('theme', theme);
      script.crossOrigin = 'anonymous';

      container.appendChild(script);
    },
    [slug]
  );

  // 初始化/重建 Utterances
  useEffect(() => {
    const theme = resolveTheme();
    setCurrentTheme(theme);
    mountUtterances(theme);
  }, [mountUtterances, resolveTheme]);

  //  監聽 theme 變化，並透過 postMessage 通知 Utterances iframe 變更主題。
  useEffect(() => {
    const observer = new MutationObserver(() => {
      const newTheme = resolveTheme();
      if (newTheme === currentTheme) return;

      setCurrentTheme(newTheme);
      const iframe = containerRef.current?.querySelector('iframe');
      if (iframe?.contentWindow)
        iframe.contentWindow.postMessage(
          { type: 'set-theme', theme: newTheme },
          'https://utteranc.es'
        );
      else mountUtterances(newTheme);
    });

    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    return () => observer.disconnect();
  }, [currentTheme, mountUtterances, resolveTheme]);

  return <div ref={containerRef} className="utterances" data-post-comments data-slug={slug} />;
};

export default PostComments;
