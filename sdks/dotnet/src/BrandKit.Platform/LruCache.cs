namespace BrandKit.Platform;

/// <summary>A map that keeps the most recently stored <c>capacity</c> entries. Not thread-safe.</summary>
internal sealed class LruCache<T>(int capacity)
{
  private readonly Dictionary<string, LinkedListNode<KeyValuePair<string, T>>> _map = new(StringComparer.Ordinal);
  private readonly LinkedList<KeyValuePair<string, T>> _order = new();

  public int Count => _map.Count;

  public bool TryGet(string key, out T value)
  {
    if (_map.TryGetValue(key, out var node))
    {
      value = node.Value.Value;
      return true;
    }
    value = default!;
    return false;
  }

  public void Set(string key, T value)
  {
    Remove(key);
    _map[key] = _order.AddLast(new KeyValuePair<string, T>(key, value));
    while (_map.Count > capacity && _order.First is { } oldest)
    {
      _order.RemoveFirst();
      _map.Remove(oldest.Value.Key);
    }
  }

  public void Remove(string key)
  {
    if (_map.Remove(key, out var node)) _order.Remove(node);
  }

  public void RemoveWhere(Func<string, T, bool> predicate)
  {
    foreach (var pair in _order.Where(pair => predicate(pair.Key, pair.Value)).ToList()) Remove(pair.Key);
  }

  public void Clear()
  {
    _map.Clear();
    _order.Clear();
  }
}
