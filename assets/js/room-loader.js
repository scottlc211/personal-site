(() => {
  const loader = document.querySelector("[data-loader]");
  const status = loader.querySelector("[data-loader-status]");
  const percent = loader.querySelector("[data-loader-percent]");
  const bar = loader.querySelector("[data-loader-bar]");
  const retry = loader.querySelector("[data-loader-retry]");
  let progress = 0;

  const showRecovery = (state, message) => {
    loader.dataset.state = state;
    status.textContent = message;
    retry.hidden = false;
  };

  // 3D 模块可能连下载或初始化都未完成，计时器由独立的入口脚本启动。
  const watchdog = setTimeout(() => {
    showRecovery("slow", "加载时间较长，可以重试或直接查看作品集。");
  }, 10_000);

  const onProgress = ({ detail }) => {
    if (detail.progress < progress) return;
    progress = detail.progress;
    bar.value = progress;
    percent.textContent = `${progress}%`;
    if (loader.dataset.state !== "slow" || progress === 100) {
      if (status.textContent !== detail.message) status.textContent = detail.message;
    }
    if (progress !== 100) return;

    clearTimeout(watchdog);
    window.removeEventListener("room:loading", onProgress);
    const moveFocus = loader.contains(document.activeElement);
    loader.classList.add("is-hidden");
    loader.inert = true;
    if (moveFocus) document.querySelector("[data-enter]").focus({ preventScroll: true });
  };
  window.addEventListener("room:loading", onProgress);

  retry.addEventListener("click", () => window.location.reload());

  import("./room.js").catch((error) => {
    clearTimeout(watchdog);
    window.removeEventListener("room:loading", onProgress);
    showRecovery("error", "3D 小屋暂时无法打开，可以重新加载或直接查看作品集。");
    console.warn("3D 小屋初始化失败", error);
  });
})();
