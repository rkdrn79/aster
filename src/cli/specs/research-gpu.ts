import type { CommandSpec } from '../args'
import { GLOBAL_FLAGS } from '../args'
import { CLI_NAME } from '../../shared/product-brand'
import { RESEARCH_WATCH_END_TURN_NOTE } from './research-runs'

export const RESEARCH_GPU_COMMAND_SPECS: CommandSpec[] = [
  {
    path: ['gpu', 'status'],
    summary: 'Show your GPU budget on SLURM hosts and the jobs Aster holds for it',
    usage: `${CLI_NAME} gpu status [--server <name> | --all] [--json]`,
    allowedFlags: [...GLOBAL_FLAGS, 'server', 'all'],
    notes: [
      'Budgets are the limits set in Aster > Compute: your max GPUs per host, and a cap and priority per project.',
      'availableGpus is the budget room left now; jobs beyond it wait held until Aster releases them.',
      '--all lists every SSH server in Aster side by side: free GPUs of the total, how many jobs wait in its SLURM queue, when SLURM expects your own pending job to start, and your budget there. Use it to choose where `run exec --on <server>` sends a Run.',
      '--all is answered by the Aster desktop. From a server, it needs the desktop attached to that server, and says so when none is.'
    ],
    examples: [
      `${CLI_NAME} gpu status --json`,
      `${CLI_NAME} gpu status --server my-cluster`,
      `${CLI_NAME} gpu status --all`
    ]
  },
  {
    path: ['gpu', 'submit'],
    summary: 'Submit a SLURM job under a project GPU budget (held when over budget)',
    usage: `${CLI_NAME} gpu submit --server <name> --project <name> --workdir <path> (--script <path> | --run <command>) --gpus <n> [--partition <p>] [--cpus <n>] [--mem <size>] [--time <limit>] [--name <job>] [--link-run <experiment>/<run-id> [--run-project <path>]] [--dry-run] [--json]`,
    allowedFlags: [
      ...GLOBAL_FLAGS,
      'server',
      'project',
      'workdir',
      'script',
      'run',
      'gpus',
      'partition',
      'cpus',
      'mem',
      'time',
      'name',
      'link-run',
      'run-project',
      'dry-run'
    ],
    notes: [
      'Over-budget jobs are submitted with --hold and released by Aster in priority order as GPUs free up.',
      '--dry-run asks the scheduler for a start estimate and the budget verdict without creating a job.',
      'The job is tagged with its project, so it counts toward that project wherever it runs.',
      "--link-run ties the job to an existing Run under .aster/experiments/ (research/experiments/ in older projects) in --run-project (default --workdir): its output goes to the Run's train.log, run.json records the job, and Aster writes how the job ended there.",
      `A real submission prints the watch to run next (JSON: watchCommand), e.g. ${CLI_NAME} research watch --job <id> --on exit. ${RESEARCH_WATCH_END_TURN_NOTE} Do not poll squeue or the log.`
    ],
    examples: [
      `${CLI_NAME} gpu submit --server my-cluster --project my-paper --workdir /scratch/me/my-paper --script scripts/train.sbatch --gpus 2 --dry-run`,
      `${CLI_NAME} gpu submit --server gpu-cluster --project my-paper --workdir /home/me/my-paper --run "python train.py" --gpus 1 --time 4:00:00`,
      `${CLI_NAME} gpu submit --server my-cluster --project my-paper --workdir /scratch/me/my-paper --script scripts/train.sbatch --gpus 2 --link-run lora-r16/seed-42`
    ]
  },
  {
    path: ['gpu', 'fit'],
    summary:
      'Estimate the GPU memory a model needs to serve or train, and how many GPUs that takes',
    usage: `${CLI_NAME} gpu fit (--model <name> | --params-b <billions> --layers <n> --heads <n> --head-dim <n> [--kv-heads <n>] [--hidden <n>] [--vocab <n>]) --vram <GiB|gpu> [--gpus <n>] [--mode inference|train] [--dtype <type>] [--kv-dtype <type>] [--batch <n>] [--seq <tokens>] [--checkpointing none|flash|full] [--optimizer adamw|adamw8bit|sgd] [--shard none|zero1|zero2|zero3] [--trainable-fraction <0-1>] [--utilization <0.1-1>] [--overhead-gib <n>] [--json]`,
    allowedFlags: [
      ...GLOBAL_FLAGS,
      'model',
      'params-b',
      'layers',
      'heads',
      'kv-heads',
      'head-dim',
      'hidden',
      'vocab',
      'vram',
      'gpus',
      'mode',
      'dtype',
      'kv-dtype',
      'batch',
      'seq',
      'checkpointing',
      'optimizer',
      'shard',
      'trainable-fraction',
      'utilization',
      'overhead-gib'
    ],
    notes: [
      'Offline arithmetic: nothing is run and no GPU is read. It tells you what to try first; peak memory from a real launch is the evidence.',
      'It prints GiB per GPU by part, the verdict (fits, tight_headroom, oom_likely, invalid_tp_divisibility), the GPUs needed at that VRAM, and the changes that make it fit.',
      '--model takes a known shape (llama-3.1-8b, llama-3.1-70b, qwen2.5-7b, mistral-7b, gpt2, ...); any shape flag overrides it. --vram takes GiB or a GPU name (a100-80g, h100, l40s, rtx-4090, ...).',
      'inference (default): weights plus KV cache for --batch sequences of --seq tokens, split over --gpus by tensor parallel (the GPU count must divide the heads). --dtype may be quantized (fp8, int8, awq4, gptq4, q4_k_m, ...); --kv-dtype is bf16 or fp8.',
      'train: weights, gradients, optimizer states (adamw keeps a fp32 master copy and two moments), activations and logits, with --batch rows of --seq tokens per GPU. --checkpointing is none (keeps attention scores), flash (default) or full (recompute each layer); --shard splits states over --gpus (zero1, zero2, zero3 = FSDP); --trainable-fraction 0.01 stands for LoRA.',
      'Exits 1 when the plan does not fit.'
    ],
    examples: [
      `${CLI_NAME} gpu fit --model llama-3.1-8b --vram a100-80g --batch 8 --seq 8192`,
      `${CLI_NAME} gpu fit --mode train --model llama-3.1-8b --vram h100 --gpus 8 --shard zero3 --checkpointing full --batch 2 --seq 4096`,
      `${CLI_NAME} gpu fit --mode train --params-b 1.3 --layers 24 --heads 16 --head-dim 128 --vram 24 --dtype bf16 --json`
    ]
  }
]
