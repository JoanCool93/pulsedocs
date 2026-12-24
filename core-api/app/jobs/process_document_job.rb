require "net/http"
require "json"

class ProcessDocumentJob < ApplicationJob
  queue_as :default

  def perform(document_id)
    document = Document.find(document_id)
    document.update!(status: :processing)
    
    uri = URI("#{ENV.fetch('AI_SERVICE_URL', 'http://localhost:3002')}/internal/embed")
    request = Net::HTTP::Post.new(uri, {
      "Content-Type" => "application/json",
      "X-Internal-Secret" => ENV.fetch("INTERNAL_API_SECRET", "super_secret_token_para_comunicacion_interna")
    })
    
    request.body = {
      document_id: document.id,
      title: document.title,
      content: document.content
    }.to_json

    response = Net::HTTP.start(uri.hostname, uri.port) { |http| http.request(request) }

    if response.is_a?(Net::HTTPSuccess)
      document.update!(status: :ready)
    else
      document.update!(status: :failed)
    end
  rescue StandardError => e
    Rails.logger.error("Error procesando documento #{document_id}: #{e.message}")
    document&.update!(status: :failed)
    raise e
  end
end
