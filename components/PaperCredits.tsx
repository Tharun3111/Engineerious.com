/** Where the paper data comes from. */
export function PaperCredits() {
  return (
    <p className="max-w-[62ch] text-[14px] leading-6 text-muted">
      Votes and code links come from{" "}
      <a href="https://huggingface.co/papers" target="_blank" rel="noopener noreferrer" className="text-accent underline underline-offset-2">Hugging Face Papers</a>.
      Titles, authors and abstracts come from{" "}
      <a href="https://arxiv.org" target="_blank" rel="noopener noreferrer" className="text-accent underline underline-offset-2">arXiv</a>.
      Votes show interest, not quality, and most of these papers have not been peer reviewed.
    </p>
  );
}
