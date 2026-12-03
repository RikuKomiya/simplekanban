import { api } from '@/lib/api';
import { qk } from '@/lib/queryKeys';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';

export function useAddComment(issueId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: string) => api.issues.addComment(issueId, { body }),
    onSuccess: () =>
      Promise.all([
        qc.invalidateQueries({ queryKey: qk.issue(issueId) }),
        qc.invalidateQueries({ queryKey: qk.issueByKeyAll() }),
      ]),
    onError: () => toast.error('Failed to post comment'),
  });
}

export function useUpdateComment(issueId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, body }: { id: string; body: string }) => api.comments.update(id, { body }),
    onSuccess: () =>
      Promise.all([
        qc.invalidateQueries({ queryKey: qk.issue(issueId) }),
        qc.invalidateQueries({ queryKey: qk.issueByKeyAll() }),
      ]),
    onError: () => toast.error('Failed to update comment'),
  });
}

export function useDeleteComment(issueId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.comments.delete(id),
    onSuccess: () =>
      Promise.all([
        qc.invalidateQueries({ queryKey: qk.issue(issueId) }),
        qc.invalidateQueries({ queryKey: qk.issueByKeyAll() }),
      ]),
    onError: () => toast.error('Failed to delete comment'),
  });
}
