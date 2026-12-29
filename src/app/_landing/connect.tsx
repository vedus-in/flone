type Line = [kind: ' ' | '+' | '~', code: string];

/** The config the app's own token page prints, as the change it makes to a file. */
const diff = (url: string): Line[] => [
  [' ', '{'],
  [' ', '  "mcpServers": {'],
  ['+', '    "flone": {'],
  ['+', '      "type": "http",'],
  ['~', `      "url": "${url}",`],
  ['+', '      "headers": {'],
  ['+', '        "Authorization": "Bearer …"'],
  ['+', '      }'],
  ['+', '    }'],
  [' ', '  }'],
  [' ', '}'],
];

const LOOK = {
  ' ': 'border-transparent text-(--lp-mute)',
  '+': 'border-(--lp-good) bg-(--lp-good)/12 text-(--lp-soft)',
  '~': 'border-(--lp-good) bg-(--lp-good)/24 text-(--lp-text)',
};

export function Connect({ url }: { url: string }) {
  return (
    <div className="lp-ink flex h-full flex-col">
      <p className="lp-mono flex h-11 shrink-0 items-center justify-between gap-4 border-b border-(--lp-line) px-5 text-(--lp-mute)">
        .mcp.json <span className="text-(--lp-text)">+7</span>
      </p>
      <pre className="lp-mono lp-scroll flex grow flex-col overflow-x-auto py-3">
        {diff(url).map(([kind, code], index) => (
          <code key={index} className={`flex min-h-7 w-full min-w-max grow items-center border-l-2 pr-5 pl-4.5 ${LOOK[kind]}`}>
            {code}
          </code>
        ))}
      </pre>
    </div>
  );
}
