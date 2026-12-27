export interface ApiProviderResponse<D> {
    data?: D;
    error?: string;
    status: number;
}

export interface RequestInitOptions<D, T> {
    // Adapts the response data to a preferred model.
    adapter?: (data: T) => D;
    cacheKey?: any[];
    // `false` neither reads nor stores the response cache; identical calls in
    // flight still share one fetch. For long-lived servers.
    memoize?: boolean;
    // `null` cancels default timeout.
    timeout?: null | number;
    type?: 'arrayBuffer' | 'blob' | 'formData' | 'json' | 'text';
}
