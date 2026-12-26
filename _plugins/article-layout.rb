require 'cgi'
require 'nokogiri'

module Jekyll
  # Build-time preparation of a post for the `article` layout.
  #
  # Takes a post's rendered HTML, plus the bibliography `distill_bibliography`
  # rendered for it, and produces what the layout prints:
  #
  #   html        the post, with Distill's <d-cite> and <d-footnote> tags
  #               replaced by plain numbered links, and the footnotes appended
  #               in the same markup kramdown uses for `[^1]` footnotes
  #   toc         the top-level h2 headings, each with its h3 children
  #   references  the reference list, with bare URLs turned into links
  #
  # Doing this at build time means a post reads correctly without JavaScript.
  class ArticleLayout
    COMMENT = /(<!--.*?-->)/m
    # `lead` matches when text comes right before the citation; any whitespace
    # there is replaced by one non-breaking space, so "[1]" stays on the line
    # of the word it follows.
    CITE = %r{(?<lead>(?<=[^\s>])\s*)?<d-cite\s+key="(?<keys>[^"]*)"\s*>\s*</d-cite>}m
    FOOTNOTE = %r{<d-footnote>(?<body>.*?)</d-footnote>}m
    URL = %r{https?://[^\s<]*[^\s<.,;:)]}

    def initialize(page_path)
      @page_path = page_path
    end

    def prepare(html, references_html)
      references = Nokogiri::HTML.fragment(references_html.to_s).at_css('ol')
      numbers = reference_numbers(references)
      footnotes = []

      # HTML comments pass through untouched, so a commented-out draft
      # paragraph cannot produce a phantom footnote.
      html = html.to_s.split(COMMENT).map do |part|
        next part if part.start_with?('<!--')

        part = part.gsub(CITE) { citation(Regexp.last_match, numbers) }
        part.gsub(FOOTNOTE) do
          footnotes << Regexp.last_match[:body].strip
          footnote_reference(footnotes.size)
        end
      end.join

      {
        'html' => html + footnote_list(footnotes),
        'toc' => table_of_contents(html),
        'references' => references && linkify(references).to_html
      }
    end

    private

    # Citation numbers follow the order of the rendered reference list, which
    # holds one `<li><span id="bibtex-key">…</span></li>` per cited work.
    def reference_numbers(list)
      return {} unless list

      list.css('li').each_with_index.to_h do |item, index|
        [item.at_css('[id]')&.[]('id'), index + 1]
      end
    end

    def citation(match, numbers)
      links = match[:keys].split(',').map(&:strip).reject(&:empty?).map do |key|
        number = numbers[key]
        next %(<a href="##{CGI.escapeHTML(key)}">#{number}</a>) if number

        Jekyll.logger.warn 'Article:', "#{@page_path}: citation key '#{key}' is not in the bibliography"
        '?'
      end
      %(#{'&nbsp;' if match[:lead]}<span class="article-cite">[#{links.join(', ')}]</span>)
    end

    def footnote_reference(number)
      %(<sup id="fnref:#{number}"><a href="#fn:#{number}" class="footnote" rel="footnote" role="doc-noteref">#{number}</a></sup>)
    end

    def footnote_list(footnotes)
      return '' if footnotes.empty?

      items = footnotes.each_with_index.map do |body, index|
        number = index + 1
        %(<li id="fn:#{number}"><p>#{body} <a href="#fnref:#{number}" class="reversefootnote" role="doc-backlink">&#8617;</a></p></li>)
      end
      %(\n<div class="footnotes" role="doc-endnotes"><ol>#{items.join}</ol></div>\n)
    end

    def table_of_contents(html)
      Nokogiri::HTML.fragment(html).children.each_with_object([]) do |node, toc|
        next unless %w[h2 h3].include?(node.name) && node['id']

        # A heading's closing full stop reads oddly in a list of links.
        title = node.text.strip.sub(/(?<!\.)\.\z/, '')
        entry = { 'id' => node['id'], 'title' => title, 'children' => [] }
        if node.name == 'h3' && toc.any?
          toc.last['children'] << entry
        else
          toc << entry
        end
      end
    end

    def linkify(list)
      list.xpath('.//text()[not(ancestor::a)]').each do |text|
        next unless text.content.match?(URL)

        linked = CGI.escapeHTML(text.content).gsub(URL) { |url| %(<a href="#{url}">#{url}</a>) }
        text.replace(Nokogiri::HTML.fragment(linked))
      end
      list
    end
  end

  module ArticleLayoutFilter
    def article_prepare(html, references_html = nil)
      ArticleLayout.new(@context.registers[:page]['path']).prepare(html, references_html)
    end
  end
end

Liquid::Template.register_filter(Jekyll::ArticleLayoutFilter)
